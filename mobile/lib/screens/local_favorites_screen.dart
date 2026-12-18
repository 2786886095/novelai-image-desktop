import '../ui/compact_workbench.dart';
import '../images/image_file_access.dart';
import '../images/coordinated_file_image.dart';
import '../ui/global_typography.dart';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../i18n/local_favorites_text.dart';
import '../i18n/app_locales.dart';
import '../services/ios_output_folder.dart';
import '../services/local_favorites.dart';
import '../state/app_state.dart';
import '../widgets/image_import_sheet.dart';
import '../ui/zoomable_image.dart';
import '../ui/studio_dropdown.dart';
import 'gallery_favorites_screen.dart';

class LocalFavoritesScreen extends StatefulWidget {
  const LocalFavoritesScreen({super.key});
  @override
  State<LocalFavoritesScreen> createState() => _LocalFavoritesScreenState();
}

class _LocalFavoritesScreenState extends State<LocalFavoritesScreen> {
  final store = MobileLocalFavorites.instance;
  LocalFavoriteLibrary? library;
  bool usingDefaultDirectory = true;
  String? error;
  String date = '', layout = 'grid';
  int page = 1, pageSize = 24;
  bool busy = false;
  int _loadRevision = 0;

  @override
  void initState() {
    super.initState();
    store.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    store.removeListener(_load);
    super.dispose();
  }

  Future<void> _load() async {
    final revision = ++_loadRevision;
    try {
      final result = await store.list();
      final isDefault = await store.isDefaultDirectory(result.directory);
      if (mounted && revision == _loadRevision) {
        setState(() {
          library = result;
          usingDefaultDirectory = isDefault;
          layout=result.view.layout;pageSize=result.view.pageSize;
          if (date.isNotEmpty &&
              !result.items.any((item) => item.prefix.startsWith(date))) {
            date = '';
          }
          final count = result.items
              .where((item) => date.isEmpty || item.prefix.startsWith(date))
              .length;
          page = page.clamp(1, (count / pageSize).ceil().clamp(1, 999999));
          error = null;
        });
      }
    } catch (e) {
      if (mounted && revision == _loadRevision) setState(() => error = '$e');
    }
  }

  Future<void> _run(Future<void> Function() operation) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await operation();
      await _load();
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _chooseDirectory(String language) async {
    String? selected;
    try {
      selected = Platform.isIOS
          ? await IosOutputFolder.choose()
          : await FilePicker.platform.getDirectoryPath();
    } catch (_) {
      if (mounted) {
        setState(() => error = localFavoritesText(language, 'noFolder'));
      }
      return;
    }
    if (selected == null) return;
    await _run(() => store.setDirectory(selected!));
  }

  Future<void> _rename(LocalFavorite item, String language) async {
    final controller = TextEditingController(text: item.name);
    final navigator = Navigator.of(context, rootNavigator: true);
    final route = DialogRoute<String>(
        context: context,
        themes: InheritedTheme.capture(from: context, to: navigator.context),
        barrierColor:
            Theme.of(context).dialogTheme.barrierColor ?? Colors.black54,
        traversalEdgeBehavior: TraversalEdgeBehavior.closedLoop,
        builder: (context) => AlertDialog(
              title: Text(localFavoritesText(language, 'rename')),
              content: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('${item.prefix}_'),
                    const SizedBox(height: 8),
                    TextField(
                      controller: controller,
                      autofocus: true,
                      maxLength: 100,
                      decoration:
                          const InputDecoration(border: OutlineInputBorder()),
                      onSubmitted: (value) => Navigator.pop(context, value),
                    )
                  ]),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: Text(localFavoritesText(language, 'cancel'))),
                FilledButton(
                    onPressed: () => Navigator.pop(context, controller.text),
                    child: Text(localFavoritesText(language, 'save')))
              ],
            ));
    final suffix = await navigator.push(route);
    // Keep the field alive until the reverse animation removes its overlay.
    await route.completed;
    controller.dispose();
    if (suffix != null && mounted) {
      await _run(() async {
        await store.rename(item.id, suffix);
      });
    }
  }

  void _preview(List<LocalFavorite> items, int index, String language) {
    final files = [
      for (final item in items)
        File('${library!.directory}${Platform.pathSeparator}${item.fileName}')
    ];
    showGalleryImagePreview(context,
        imageCount: files.length,
        imageBuilder: (_, i) {
          final file = files[i];
          return ImageFiles.keepVisible(file.path)
              ? imageFile(file, fit: BoxFit.contain)
              : Center(
                  child: Text(localFavoritesText(language, 'missing'),
                      style: const TextStyle(color: Colors.white)));
        },
        initialIndex: index,
        imagePaths: files.map((file) => file.path).toList(),
        captions: [for (final item in items) item.fileName],
        footerBuilder: (context, current) => FilledButton.tonalIcon(
            icon: const Icon(Icons.auto_awesome),
            label: Text(localFavoritesText(language, 'apply')),
            onPressed: ImageFiles.keepVisible(files[current].path) ? () async {
              final owner = this.context.read<AppState>();
              final applied = await chooseImageImport(context, files[current].path,
                  fixedUse: ImageImportUse.image, owner: owner);
              if (applied && context.mounted) Navigator.pop(context);
            } : null),
        actionsBuilder: (context, current) => IconButton(
            tooltip: mobileUiTextFor(language, 'gallery.share'),
            color: Colors.white,
            icon: const Icon(Icons.share_outlined),
            onPressed: ImageFiles.keepVisible(files[current].path)
                ? () => shareImageFile(context, files[current].path)
                : null));
  }

  @override
  Widget build(BuildContext context) {
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => localFavoritesText(language, key);
    final current = library;
    final dates =
        current?.items.map((e) => e.prefix.substring(0, 8)).toSet().toList() ??
            [];
    dates.sort((a, b) => b.compareTo(a));
    final view=current?.view??const FavoriteView();
    final filtered = sortLocalFavoriteItems(
      (current?.items ?? const <LocalFavorite>[]).where((item)=>date.isEmpty||item.prefix.startsWith(date)),view);
    final pages = (filtered.length / pageSize).ceil().clamp(1, 999999);
    final shownPage = page.clamp(1, pages);
    final visible = layout == 'masonry'
        ? filtered
        : filtered.skip((shownPage - 1) * pageSize).take(pageSize).toList();
    return Scaffold(
      appBar: workbenchAppBar(context, AppBar(title: studioAppBarTitle(context, Text(t('title'))), actions: [
        IconButton(
            tooltip: t('online'),
            icon: const Icon(Icons.public),
            onPressed: () => Navigator.push(
                context,
                MaterialPageRoute<void>(
                    builder: (_) => const GalleryFavoritesScreen()))),
      ])),
      body: Column(children: [
        if (current != null)
          Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(t('local'),
                        style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 8),
                    Row(children: [
                      Expanded(
                          child: Text('${t('directory')}: ${current.directory}',
                              overflow: TextOverflow.ellipsis)),
                      OutlinedButton(
                          onPressed:
                              busy ? null : () => _chooseDirectory(language),
                          child: Text(t('choose'))),
                      if (!usingDefaultDirectory) ...[
                        const SizedBox(width: 6),
                        TextButton(
                            onPressed: busy ? null : () => _run(store.resetDirectory),
                            child: Text(t('resetDir'))),
                      ],
                    ]),
                    Wrap(spacing: 8, children: [
                      StudioDropdownButton<String>(
                          key:const ValueKey('favorites-date'),
                          value: date,
                          items: [
                            DropdownMenuItem(value: '', child: Text(t('all'))),
                            for (final d in dates)
                              DropdownMenuItem(value: d, child: Text(d))
                          ],
                          onChanged: (v) => setState(() {
                                date = v ?? '';
                                page = 1;
                              })),
                      StudioDropdownButton<String>(
                          value: layout,
                          items: ['grid', 'masonry']
                              .map((v) =>
                                  DropdownMenuItem(value: v, child: Text(t(v))))
                              .toList(),
                          onChanged: busy?null:(v)=>_run(()=>store.saveView(layout:v))),
                      if (layout != 'masonry') StudioDropdownButton<int>(
                          value: pageSize,
                          items: [12, 24, 48, 96]
                              .map((n) => DropdownMenuItem(
                                  value: n, child: Text('${t('size')} $n')))
                              .toList(),
                          onChanged: busy?null:(v){page=1;_run(()=>store.saveView(pageSize:v));}),
                      StudioDropdownButton<String>(key:const ValueKey('favorites-sort-by'),value:view.sortBy,
                        items:['savedAt','generatedAt'].map((v)=>DropdownMenuItem(value:v,child:Text(t(v)))).toList(),
                        onChanged:busy?null:(v){page=1;_run(()=>store.saveView(sortBy:v));}),
                      StudioDropdownButton<String>(key:const ValueKey('favorites-sort-direction'),value:view.sortDirection,
                        items:['desc','asc'].map((v)=>DropdownMenuItem(value:v,child:Text(t(v)))).toList(),
                        onChanged:busy?null:(v){page=1;_run(()=>store.saveView(sortDirection:v));}),
                    ]),
                    Text(t('sortTimeNote'),style:Theme.of(context).textTheme.bodySmall),
                  ])),
        if (error != null)
          Padding(
              padding: const EdgeInsets.all(12),
              child: Text('${t('error')}: $error',
                  style:
                      TextStyle(color: Theme.of(context).colorScheme.error))),
        Expanded(
            child: current == null
                ? (error != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text('${t('error')}: $error',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                      color: Theme.of(context)
                                          .colorScheme
                                          .error)),
                              const SizedBox(height: 12),
                              FilledButton.icon(
                                onPressed: () {
                                  setState(() => error = null);
                                  _load();
                                },
                                icon: const Icon(Icons.refresh),
                                label: Text(language.startsWith('zh')
                                    ? '重试'
                                    : 'Retry'),
                              ),
                            ],
                          ),
                        ),
                      )
                    : const Center(child: CircularProgressIndicator()))
                : visible.isEmpty
                    ? Center(child: Text(t('empty')))
                    : LayoutBuilder(builder: (context, bounds) {
                        final columns = (bounds.maxWidth / 190)
                            .floor().clamp(layout == 'masonry' ? 1 : 2, 6);
                        if (layout == 'masonry') {
                          // Ordered rows keep the existing sort readable from
                          // left to right. Unlike CSS-style columns, every next
                          // row continues the same sequence. Rows are lazy and
                          // use the complete filter, not a hidden finite page.
                          return ListView.builder(
                              key: const ValueKey('favorites-masonry'),
                              padding: const EdgeInsets.all(8),
                              itemCount: (visible.length / columns).ceil(),
                              itemBuilder: (context, row) => Row(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      for (var col = 0; col < columns; col++)
                                        Expanded(
                                            child: row * columns + col < visible.length
                                                ? _card(visible[row * columns + col],
                                                    visible, row * columns + col,
                                                    language, masonry: true)
                                                : const SizedBox.shrink()),
                                    ]));
                        }
                        return GridView.builder(
                            padding: const EdgeInsets.all(8),
                            gridDelegate:
                                SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: columns,
                                    mainAxisExtent: 226,
                                    mainAxisSpacing: 8,
                                    crossAxisSpacing: 8),
                            itemCount: visible.length,
                            itemBuilder: (context, i) =>
                                _card(visible[i], visible, i, language));
                      })),
        if (layout != 'masonry' && pages > 1)
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            IconButton(
                tooltip: t('previous'),
                onPressed: shownPage <= 1 ? null : () => setState(() => page--),
                icon: const Icon(Icons.chevron_left)),
            Text('$shownPage / $pages'),
            IconButton(
                tooltip: t('next'),
                onPressed:
                    shownPage >= pages ? null : () => setState(() => page++),
                icon: const Icon(Icons.chevron_right)),
          ]),
      ]),
    );
  }

  Widget _card(
      LocalFavorite item, List<LocalFavorite> items, int index, String language,
      {bool masonry = false}) {
    final file =
        File('${library!.directory}${Platform.pathSeparator}${item.fileName}');
    final exists = ImageFiles.keepVisible(file.path);
    // The original dimensions are part of the validated favorite prefix.
    // Reserve that ratio before file decoding so lazy rows do not collapse
    // to zero height and materialize the entire library during the first frame.
    final dimensions = RegExp(r'^\d{8}_(\d+)x(\d+)_').firstMatch(item.prefix);
    final sourceWidth = int.tryParse(dimensions?.group(1) ?? '') ?? 0;
    final sourceHeight = int.tryParse(dimensions?.group(2) ?? '') ?? 0;
    final ratio = sourceWidth > 0 && sourceHeight > 0
        ? sourceWidth / sourceHeight : 1.0;
    final image = InkWell(
        onTap: exists ? () => _preview(items, index, language) : null,
        child: exists
            ? imageFile(file,
                width: double.infinity,
                fit: masonry ? BoxFit.contain : BoxFit.cover,
                filterQuality: FilterQuality.low,
                cacheWidth: 440)
            : Center(child: Text(localFavoritesText(language, 'missing'))));
    return Card(
        key: ValueKey('favorite-${item.id}'),
        clipBehavior: Clip.antiAlias,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (masonry)
            AspectRatio(aspectRatio: ratio, child: image)
          else
            Expanded(child: image),
          Text(item.fileName, maxLines: 1, overflow: TextOverflow.ellipsis),
          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
            IconButton(
                tooltip: localFavoritesText(language, 'apply'),
                onPressed: busy || !exists ? null : () => chooseImageImport(context, file.path, fixedUse: ImageImportUse.image),
                icon: const Icon(Icons.auto_awesome)),
            IconButton(
                tooltip: localFavoritesText(language, 'rename'),
                onPressed:
                    busy || !exists ? null : () => _rename(item, language),
                icon: const Icon(Icons.drive_file_rename_outline)),
            IconButton(
                tooltip: localFavoritesText(language, 'remove'),
                onPressed:
                    busy ? null : () => _run(() => store.remove(item.id)),
                icon: const Icon(Icons.bookmark_remove_outlined)),
          ]),
        ]));
  }
}
