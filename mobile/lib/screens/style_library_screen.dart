import '../ui/compact_workbench.dart';
import '../ui/managed_dialog.dart';
import '../images/coordinated_file_image.dart';
import '../ui/global_typography.dart';
import 'dart:io';
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:file_picker/file_picker.dart';
import 'package:http/http.dart' as http;
import '../models/nai_models.dart';
import '../models/style_library.dart';
import 'mobile_bulk_controls.dart';
import '../state/app_state.dart';
import '../i18n/style_library_text.dart';
import '../ui/studio_dropdown.dart';
import '../ui/zoomable_image.dart';
import '../services/gallery_download.dart';
import '../services/style_prompt_segments.dart';

Future<bool> confirmStyleGroupDeletion(
  BuildContext context, {
  required String group,
  required String language,
}) async {
  final labels = styleLibraryText(language);
  return await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: Text(labels['deleteGroupTitle']!.replaceAll('{name}', group)),
          content: Text(labels['deleteGroupHint']!),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: Text(labels['cancel']!),
            ),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: Theme.of(dialogContext).colorScheme.error,
                foregroundColor: Theme.of(dialogContext).colorScheme.onError,
              ),
              onPressed: () => Navigator.pop(dialogContext, true),
              child: Text(labels['deleteGroup']!),
            ),
          ],
        ),
      ) ==
      true;
}

class StyleSortPicker extends StatelessWidget {
  const StyleSortPicker({super.key});
  @override
  Widget build(BuildContext context) {
    final (language, rawSort) = context.select<AppState, (String, String)>(
      (s) => (s.settings.language, s.settings.stylePromptPresetSort),
    );
    final t = styleLibraryText(language);
    final value = styleSorts.contains(rawSort) ? rawSort : 'default';
    return StudioDropdownButton<String>(
        value: value,
        isExpanded: true,
        items: styleSorts
            .map((v) => DropdownMenuItem(
                value: v, child: Text(t[v == 'name' ? 'nameSort' : v]!)))
            .toList(),
        onChanged: (v) {
          if (v != null) {
            context
                .read<AppState>()
                .updateStyleLibrary((s) => s.stylePromptPresetSort = v)
                .catchError((Object e) {
              if (context.mounted) {
                ScaffoldMessenger.of(context)
                    .showSnackBar(SnackBar(content: Text('$e')));
              }
            });
          }
        });
  }
}

class SaveGalleryStyleButton extends StatefulWidget {
  final String name, prompt;
  final List<String> images;
  const SaveGalleryStyleButton(
      {super.key,
      required this.name,
      required this.prompt,
      required this.images});
  @override
  State<SaveGalleryStyleButton> createState() => _SaveGalleryStyleButtonState();
}

class _SaveGalleryStyleButtonState extends State<SaveGalleryStyleButton> {
  bool busy = false;
  @override
  Widget build(BuildContext context) {
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    final state = context.read<AppState>();
    final t = styleLibraryText(language);
    return FilledButton.tonalIcon(
        icon: const Icon(Icons.bookmark_add_outlined),
        label: Text(busy ? '…' : t['saveStyle']!),
        onPressed: busy
            ? null
            : () async {
                setState(() => busy = true);
                final client = http.Client();
                Directory? temp;
                bool committed = false;
                final p = StylePromptPreset(
                    id: 'style-${DateTime.now().microsecondsSinceEpoch}',
                    name: widget.name.isEmpty ? widget.prompt : widget.name,
                    prompt: widget.prompt,
                    createdAt: DateTime.now().toIso8601String());
                try {
                  temp =
                      await Directory.systemTemp.createTemp('style-preview-');
                  for (final url in widget.images
                      .where((u) => u.isNotEmpty)
                      .toSet()
                      .take(9)) {
                    final data = await fetchGalleryImage(client, url,
                        {'Referer': 'https://novelai.quicktagcloud.com/'});
                    final f = File(
                        '${temp.path}/${p.previewImages.length}.${data.extension}');
                    await f.writeAsBytes(data.bytes);
                    final copied = await state.storage
                        .copyStylePromptPreviewImage(
                            presetId: p.id,
                            sourcePath: f.path,
                            sourceName: f.uri.pathSegments.last);
                    if (copied == null) {
                      throw const FormatException('Preview import failed');
                    }
                    p.previewImages.add(copied);
                  }
                  await state
                      .updateStyleLibrary((s) => s.stylePromptPresets.add(p));
                  committed = true;
                  if (context.mounted) {
                    ScaffoldMessenger.of(context)
                        .showSnackBar(SnackBar(content: Text(t['saved']!)));
                  }
                } catch (e) {
                  if (context.mounted) {
                    ScaffoldMessenger.of(context)
                        .showSnackBar(SnackBar(content: Text('$e')));
                  }
                } finally {
                  client.close();
                  if (!committed) {
                    await state.storage.deleteStylePromptPreviewImages(p.id);
                  }
                  await temp?.delete(recursive: true);
                  if (mounted) setState(() => busy = false);
                }
              });
  }
}

class StyleLibraryScreen extends StatefulWidget {
  final VoidCallback? onApply;
  const StyleLibraryScreen({super.key, this.onApply});
  @override
  State<StyleLibraryScreen> createState() => _StyleLibraryScreenState();
}

class _StyleLibraryScreenState extends State<StyleLibraryScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  String query = '', group = '';
  bool busy = false;
  String? error;

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }
  Future<void> run(Future<void> Function() work) async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await work();
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> edit(AppState state, [StylePromptPreset? preset]) async {
    await Navigator.push<void>(
        context,
        MaterialPageRoute(
            builder: (_) => _StyleEditor(
                preset: preset, group: group.isEmpty ? 'Default' : group)));
  }

  Future<String?> ask(String title) async {
    final c = TextEditingController();
    return showManagedDialog<String>(
        context: context,
        disposables: [c],
        builder: (context) => AlertDialog(
                title: Text(title),
                content: TextField(controller: c, autofocus: true),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(context),
                      child: Text(styleLibraryText(this
                          .context
                          .read<AppState>()
                          .settings
                          .language)['cancel']!)),
                  FilledButton(
                      onPressed: () => Navigator.pop(context, c.text.trim()),
                      child: Text(styleLibraryText(this
                          .context
                          .read<AppState>()
                          .settings
                          .language)['save']!))
                ]));
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>(),
        t = styleLibraryText(state.settings.language),
        s = state.settings;
    final groups = {
      'Default',
      ...s.stylePromptPresetGroups,
      ...s.stylePromptPresets.map((p) => p.group)
    }.toList();
    final queryLower = query.toLowerCase();
    final visible = sortStyles(s.stylePromptPresets, s.stylePromptPresetSort)
        .where((p) =>
            (group.isEmpty || p.group == group) &&
            (queryLower.isEmpty ||
                '${p.name}\n${p.prompt}'.toLowerCase().contains(queryLower)))
        .toList();
    final includedIds = <String>{
      for (final seg
          in parseStylePromptSegments(state.params.stylePrompt, s.stylePromptPresets))
        if (seg.preset != null) seg.preset!.id,
    };
    final composerUi = styleComposerCopy(s.language);
    Future<void> manage(bool attach) async {
      final move = await showDialog<MobileStyleMove>(context: context, builder: (_) =>
        MoveMobileStylesDialog(styles: visible, groups: groups, language: s.language, attach: attach));
      if (!mounted || move == null) return;
      if (!attach) { await run(() => state.moveStylePresetsTogether(move.ids, move.group)); return; }
      await run(() async {
        final pick = await FilePicker.platform.pickFiles(allowMultiple:true, type:FileType.custom,
          allowedExtensions:['jpg','jpeg','png','webp']);
        if (!context.mounted || pick == null || pick.files.isEmpty) return;
        final sources = [for(final f in pick.files) if(f.path!=null) (path:f.path!,name:f.name)];
        if(sources.length!=pick.files.length) throw StateError('Unreadable image');
        final ok = await showDialog<bool>(context:context,builder:(c)=>AlertDialog(
          title:Text(mobileBulkLabels(s.language)[12]),
          content:Text('${t['title']}: ${move.ids.length}\n${t['images']}: ${sources.length} × ${move.ids.length}'),
          actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(t['cancel']!)),
          FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(MaterialLocalizations.of(c).okButtonLabel))]));
        if(mounted && ok==true) await state.attachStyleExamplesTogether(move.ids,sources);
      });
    }
    return Scaffold(
        appBar: workbenchAppBar(context, AppBar(title: studioAppBarTitle(context, Text(t['title']!)), actions: [
          IconButton(
              tooltip: t['new'],
              onPressed: busy ? null : () => edit(state),
              icon: const Icon(Icons.add)),
          IconButton(
              tooltip: t['batch'],
              onPressed: busy
                  ? null
                  : () => Navigator.push(
                      context,
                      MaterialPageRoute(
                          builder: (_) => _StyleBatch(
                              group: group.isEmpty ? 'Default' : group))),
              icon: const Icon(Icons.playlist_add))
        ])),
        body: SafeArea(
            child: Column(children: [
          Padding(
              padding: const EdgeInsets.all(12),
              child: Column(children: [
                TextField(
                    controller: _searchCtrl,
                    decoration: InputDecoration(
                        labelText: t['search'],
                        prefixIcon: const Icon(Icons.search),
                        suffixIcon: query.isEmpty
                            ? null
                            : IconButton(
                                icon: const Icon(Icons.clear),
                                onPressed: () {
                                  _searchCtrl.clear();
                                  setState(() => query = '');
                                },
                              )),
                    onChanged: (v) => setState(() => query = v)),
                Row(children: [
                  Expanded(
                      child: StudioDropdownButton<String>(
                          value: groups.contains(group) ? group : '',
                          isExpanded: true,
                          items: [
                            DropdownMenuItem(value: '', child: Text(t['all']!)),
                            ...groups.map((g) =>
                                DropdownMenuItem(value: g, child: Text(g)))
                          ],
                          onChanged: (v) => setState(() => group = v ?? ''))),
                  IconButton(
                      tooltip: t['newGroup'],
                      icon: const Icon(Icons.create_new_folder_outlined),
                      onPressed: busy
                          ? null
                          : () async {
                              final name = await ask(t['newGroup']!);
                              if (name != null && name.isNotEmpty) {
                                await run(() => state.updateStyleLibrary((s) {
                                      if (!s.stylePromptPresetGroups
                                          .contains(name)) {
                                        s.stylePromptPresetGroups.add(name);
                                      }
                                    }));
                              }
                            }),
                  IconButton(
                      tooltip: t['deleteGroup'],
                      icon: const Icon(Icons.folder_delete_outlined),
                      onPressed: busy || group.isEmpty || group == 'Default'
                          ? null
                          : () async {
                              final target = group;
                              final confirmed = await confirmStyleGroupDeletion(
                                context,
                                group: target,
                                language: s.language,
                              );
                              if (!confirmed || !context.mounted || busy) return;
                              await run(() async {
                                await state.updateStyleLibrary((s) {
                                  s.stylePromptPresetGroups.remove(target);
                                  for (final p in s.stylePromptPresets) {
                                    if (p.group == target) p.group = 'Default';
                                  }
                                });
                                if (mounted && group == target) {
                                  setState(() => group = '');
                                }
                              });
                            })
                ]),
                const StyleSortPicker(),
                Wrap(children:[
                  for(final attach in [false,true]) TextButton.icon(
                    onPressed:busy||visible.isEmpty?null:()=>manage(attach),
                    icon:Icon(attach?Icons.add_photo_alternate_outlined:Icons.drive_file_move_outline),
                    label:Text(mobileBulkLabels(s.language)[attach?12:8]))]),
                if (error != null)
                  Text(error!,
                      style:
                          TextStyle(color: Theme.of(context).colorScheme.error))
              ])),
          if (busy) const LinearProgressIndicator(),
          Expanded(
              child: visible.isEmpty
                  ? Center(child: Text(t['empty']!))
                  : ReorderableListView.builder(
                      buildDefaultDragHandles: false,
                      padding: const EdgeInsets.fromLTRB(12, 0, 12, 24),
                      itemCount: visible.length,
                      onReorder: (a, b) {
                        if (b > a) b--;
                        if (!busy) {
                          run(() => state.updateStyleLibrary((s) {
                                moveStyle(
                                    s.stylePromptPresets,
                                    visible[a].id,
                                    visible[b].id,
                                    visible.map((p) => p.id).toList());
                                s.stylePromptPresetSort = 'custom';
                              }));
                        }
                      },
                      itemBuilder: (context, i) {
                        final p = visible[i];
                        return Card(
                            key: ValueKey(p.id),
                            child: Padding(
                                padding: const EdgeInsets.all(12),
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(children: [
                                        ReorderableDragStartListener(
                                            index: i,
                                            enabled: !busy,
                                            child: const Padding(
                                                padding: EdgeInsets.all(12),
                                                child:
                                                    Icon(Icons.drag_handle))),
                                        if (p.previewImages.isNotEmpty)
                                          _StylePreviewCover(preset: p),
                                        const SizedBox(width: 8),
                                        Expanded(
                                            child: Text(p.name,
                                                style: Theme.of(context)
                                                    .textTheme
                                                    .titleMedium))
                                      ]),
                                      Text(
                                          '${p.group} · ${t['rating']} ${p.rating}/5 · ${t['uses']} ${p.usageCount}'),
                                      Text(p.prompt,
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis),
                                      Wrap(spacing: 8, children: [
                                        TextButton(
                                            onPressed: busy
                                                ? null
                                                : () => edit(state, p),
                                            child: Text(t['edit']!)),
                                        TextButton(
                                            onPressed: busy
                                                ? null
                                                : () {
                                                    state
                                                        .applyStylePromptPreset(
                                                            p);
                                                    widget.onApply?.call();
                                                  },
                                            child: Text(t['apply']!)),
                                        Builder(builder: (context) {
                                          final included =
                                              includedIds.contains(p.id);
                                          return TextButton(
                                            style: included
                                                ? TextButton.styleFrom(
                                                    foregroundColor:
                                                        Theme.of(context)
                                                            .colorScheme
                                                            .error)
                                                : null,
                                            onPressed: busy || p.prompt.trim().isEmpty
                                                ? null
                                                : () {
                                                    if (included) {
                                                      state.setParam((params) =>
                                                          params.stylePrompt =
                                                              removePresetFromStylePrompt(
                                                                  params.stylePrompt,
                                                                  p,
                                                                  s.stylePromptPresets));
                                                    } else {
                                                      state.applyStylePromptPreset(p,
                                                          append: true);
                                                      widget.onApply?.call();
                                                    }
                                                  },
                                            child: Text(included
                                                ? composerUi.removeFromPrompt
                                                : t['appendStyle']!),
                                          );
                                        }),
                                        IconButton(
                                            tooltip: t['moveUp'],
                                            onPressed: busy || i == 0
                                                ? null
                                                : () => run(() => state
                                                        .updateStyleLibrary(
                                                            (s) {
                                                      moveStyle(
                                                          s.stylePromptPresets,
                                                          p.id,
                                                          visible[i - 1].id,
                                                          visible
                                                              .map((p) => p.id)
                                                              .toList());
                                                      s.stylePromptPresetSort =
                                                          'custom';
                                                    })),
                                            icon:
                                                const Icon(Icons.arrow_upward)),
                                        IconButton(
                                            tooltip: t['moveDown'],
                                            onPressed: busy ||
                                                    i == visible.length - 1
                                                ? null
                                                : () => run(() => state
                                                        .updateStyleLibrary(
                                                            (s) {
                                                      moveStyle(
                                                          s.stylePromptPresets,
                                                          p.id,
                                                          visible[i + 1].id,
                                                          visible
                                                              .map((p) => p.id)
                                                              .toList());
                                                      s.stylePromptPresetSort =
                                                          'custom';
                                                    })),
                                            icon: const Icon(
                                                Icons.arrow_downward)),
                                        IconButton(
                                            tooltip: t['delete'],
                                            onPressed: busy
                                                ? null
                                                : () async {
                                                    final yes = await showDialog<
                                                            bool>(
                                                        context: context,
                                                        builder: (context) =>
                                                            AlertDialog(
                                                                title: Text(t[
                                                                    'confirmDelete']!),
                                                                actions: [
                                                                  TextButton(
                                                                      onPressed: () => Navigator.pop(
                                                                          context,
                                                                          false),
                                                                      child: Text(
                                                                          t['cancel']!)),
                                                                  TextButton(
                                                                      onPressed: () => Navigator.pop(
                                                                          context,
                                                                          true),
                                                                      child: Text(
                                                                          t['delete']!))
                                                                ]));
                                                    if (yes == true) {
                                                      await run(() => state
                                                          .removeStylePromptPreset(
                                                              p.id));
                                                    }
                                                  },
                                            icon: const Icon(
                                                Icons.delete_outline))
                                      ])
                                    ])));
                      }))
        ])));
  }
}

class _StyleEditor extends StatefulWidget {
  final StylePromptPreset? preset;
  final String group;
  const _StyleEditor({this.preset, required this.group});
  @override
  State<_StyleEditor> createState() => _StyleEditorState();
}

class _StyleEditorState extends State<_StyleEditor> {
  late final p = widget.preset == null
      ? StylePromptPreset(
          id: 'style-${DateTime.now().microsecondsSinceEpoch}',
          name: '',
          prompt: '',
          group: widget.group,
          createdAt: DateTime.now().toIso8601String())
      : StylePromptPreset.fromJson(widget.preset!.toJson());
  late final name = TextEditingController(text: p.name),
      prompt = TextEditingController(text: p.prompt),
      ratingInput = TextEditingController(text: p.rating.toString());
  double? get inputRating => double.tryParse(ratingInput.text.trim());
  bool get validRating =>
      inputRating != null &&
      inputRating!.isFinite &&
      inputRating! >= 0 &&
      inputRating! <= 5;
  bool busy = false, committed = false;
  AppState? app;
  final imported = <StylePromptPreviewImage>[];
  Future<void> cleanup() async {
    for (final im in imported) {
      if (!committed || !p.previewImages.any((x) => x.id == im.id)) {
        await app?.storage.deleteStylePromptPreviewImage(p.id, im);
      }
    }
  }

  String? error;
  @override
  void dispose() {
    unawaited(cleanup());
    name.dispose();
    prompt.dispose();
    ratingInput.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>(),
        t = styleLibraryText(state.settings.language),
        groups = {
          'Default',
          p.group,
          ...state.settings.stylePromptPresetGroups,
          ...state.settings.stylePromptPresets.map((p) => p.group)
        };
    app = state;
    return PopScope(
        canPop: !busy,
        child: Scaffold(
            appBar: workbenchAppBar(context, AppBar(title: studioAppBarTitle(context, Text(t['edit']!)))),
            body: ListView(padding: const EdgeInsets.all(16), children: [
              TextField(
                  controller: name,
                  decoration: InputDecoration(labelText: t['name'])),
              const SizedBox(height: 12),
              TextField(
                  controller: prompt,
                  minLines: 4,
                  maxLines: 10,
                  decoration: InputDecoration(labelText: t['prompt'])),
              const SizedBox(height: 12),
              StudioDropdownButton<String>(
                  value: p.group,
                  isExpanded: true,
                  items: groups
                      .map((g) => DropdownMenuItem(value: g, child: Text(g)))
                      .toList(),
                  onChanged: (v) => setState(() => p.group = v!)),
              TextField(
                  key: const ValueKey('style-rating-input'),
                  controller: ratingInput,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(
                      labelText: t['rating'],
                      suffixText: '/ 5',
                      errorText: validRating ? null : t['ratingRange']),
                  onChanged: (_) => setState(() {})),
              Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: p.previewImages
                      .map((im) => SizedBox(
                          width: 112,
                          child: Column(children: [
                            InkWell(
                                onTap: () => showGalleryImagePreview(context,
                                    initialIndex: p.previewImages.indexOf(im),
                                    images: p.previewImages
                                        .map(
                                            (x) => imageFile(File(x.filePath)))
                                        .toList()),
                                child: imageFile(File(im.filePath),
                                    height: 100,
                                    width: 112,
                                    cacheWidth: 280,
                                    filterQuality: FilterQuality.low,
                                    fit: BoxFit.contain)),
                            TextButton(
                                key: ValueKey('style-set-cover-${im.id}'),
                                onPressed: busy ? null : () => setState(() => p.coverImageId = im.id),
                                child: Text(p.coverIndex == p.previewImages.indexOf(im) ? t['cover']! : t['setCover']!)),
                            TextButton(
                                onPressed: busy
                                    ? null
                                    : () async {
                                        final yes = await showDialog<bool>(
                                            context: context,
                                            builder: (dialogContext) =>
                                                AlertDialog(
                                                    title: Text(t[
                                                        'confirmImageDelete']!),
                                                    content: Text(im.name),
                                                    actions: [
                                                      TextButton(
                                                          onPressed: () =>
                                                              Navigator.pop(
                                                                  dialogContext,
                                                                  false),
                                                          child: Text(
                                                              t['cancel']!)),
                                                      FilledButton(
                                                          onPressed: () =>
                                                              Navigator.pop(
                                                                  dialogContext,
                                                                  true),
                                                          child: Text(
                                                              t['delete']!)),
                                                    ]));
                                        if (yes == true && mounted) {
                                          setState(
                                              () => p.previewImages.remove(im));
                                        }
                                      },
                                child: Text(t['delete']!))
                          ])))
                      .toList()),
              OutlinedButton.icon(
                  onPressed: busy || p.previewImages.length >= 9
                      ? null
                      : () async {
                          setState(() => busy = true);
                          try {
                            final result = await FilePicker.platform.pickFiles(
                                type: FileType.custom,
                                allowedExtensions: [
                                  'png',
                                  'jpg',
                                  'jpeg',
                                  'webp'
                                ],
                                allowMultiple: true);
                            for (final f in result?.files
                                    .take(9 - p.previewImages.length) ??
                                <PlatformFile>[]) {
                              if (f.path == null) continue;
                              final im = await state.storage
                                  .copyStylePromptPreviewImage(
                                      presetId: p.id,
                                      sourcePath: f.path!,
                                      sourceName: f.name);
                              if (im != null) {
                                p.previewImages.add(im);
                                imported.add(im);
                              }
                            }
                          } catch (e) {
                            error = '$e';
                          } finally {
                            if (mounted) setState(() => busy = false);
                          }
                        },
                  icon: const Icon(Icons.add_photo_alternate_outlined),
                  label:
                      Text('${t['addImages']} · ${p.previewImages.length}/9')),
              if (error != null) Text(error!),
              const SizedBox(height: 16),
              FilledButton(
                  onPressed: busy || !validRating
                      ? null
                      : () async {
                          if (name.text.trim().isEmpty ||
                              prompt.text.trim().isEmpty) {
                            setState(
                                () => error = '${t['name']} / ${t['prompt']}');
                            return;
                          }
                          if (!validRating) return;
                          p.rating = inputRating!;
                          p.name = name.text.trim();
                          p.prompt = prompt.text.trim();
                          setState(() => busy = true);
                          try {
                            await state.updateStyleLibrary((s) {
                              final i = s.stylePromptPresets
                                  .indexWhere((x) => x.id == p.id);
                              if (i < 0) {
                                s.stylePromptPresets.add(p);
                              } else {
                                p.usageCount =
                                    s.stylePromptPresets[i].usageCount;
                                p.sortOrder = s.stylePromptPresets[i].sortOrder;
                                s.stylePromptPresets[i] = p;
                              }
                            });
                            committed = true;
                            for (final im in widget.preset?.previewImages ??
                                <StylePromptPreviewImage>[]) {
                              if (!p.previewImages.any((x) => x.id == im.id)) {
                                await state.storage
                                    .deleteStylePromptPreviewImage(p.id, im);
                              }
                            }
                            if (context.mounted) {
                              Navigator.pop(context);
                            }
                          } catch (e) {
                            if (mounted) {
                              setState(() => error = '$e');
                            }
                          } finally {
                            if (mounted) {
                              setState(() => busy = false);
                            }
                          }
                        },
                  child: Text(t['save']!))
            ])));
  }
}

class _StyleBatch extends StatefulWidget {
  final String group;
  const _StyleBatch({required this.group});
  @override
  State<_StyleBatch> createState() => _StyleBatchState();
}

class _StyleBatchState extends State<_StyleBatch> {
  final lines = TextEditingController();
  List<PlatformFile> images = [];
  String match = 'none';
  bool busy = false;
  String? error;
  @override
  void dispose() {
    lines.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>(),
        t = styleLibraryText(state.settings.language);
    return Scaffold(
        appBar: workbenchAppBar(context, AppBar(title: studioAppBarTitle(context, Text(t['batch']!)))),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          Text(t['lines']!),
          TextField(controller: lines, minLines: 6, maxLines: 12),
          const SizedBox(height: 12),
          StudioDropdownButton<String>(
              value: match,
              isExpanded: true,
              items: [
                DropdownMenuItem(value: 'none', child: Text(t['none']!)),
                DropdownMenuItem(value: 'order', child: Text(t['byOrder']!)),
                DropdownMenuItem(value: 'name', child: Text(t['byName']!))
              ],
              onChanged: busy ? null : (v) => setState(() => match = v!)),
          OutlinedButton(
              onPressed: busy
                  ? null
                  : () async {
                      final r = await FilePicker.platform.pickFiles(
                          type: FileType.custom,
                          allowedExtensions: ['png', 'jpg', 'jpeg', 'webp'],
                          allowMultiple: true);
                      if (r != null) setState(() => images = r.files);
                    },
              child: Text('${t['selectImages']} · ${images.length}')),
          Text(images.map((f) => f.name).join(', ')),
          if (error != null) Text(error!),
          FilledButton(
              onPressed: busy
                  ? null
                  : () async {
                      final rows = parseStyleLines(lines.text);
                      if (rows.isEmpty) return;
                      setState(() => busy = true);
                      final created = <StylePromptPreset>[];
                      bool committed = false;
                      try {
                        final matches = matchStyleImages(
                            images.map((f) => f.name).toList(),
                            rows.map((r) => r.name).toList(),
                            match);
                        for (final row in rows.indexed) {
                          final p = StylePromptPreset(
                              id: 'style-${DateTime.now().microsecondsSinceEpoch}-${row.$1}',
                              name: row.$2.name,
                              prompt: row.$2.prompt,
                              group: widget.group,
                              createdAt: DateTime.now().toIso8601String());
                          created.add(p);
                          for (final name in matches[row.$1]) {
                            final f = images.firstWhere((f) => f.name == name);
                            if (f.path == null) throw FormatException(name);
                            final im = await state.storage
                                .copyStylePromptPreviewImage(
                                    presetId: p.id,
                                    sourcePath: f.path!,
                                    sourceName: f.name);
                            if (im == null) throw FormatException(name);
                            p.previewImages.add(im);
                          }
                        }
                        await state.updateStyleLibrary(
                            (s) => s.stylePromptPresets.addAll(created));
                        committed = true;
                        if (context.mounted) Navigator.pop(context);
                      } catch (e) {
                        if (mounted) setState(() => error = '$e');
                      } finally {
                        if (!committed) {
                          for (final p in created) {
                            await state.storage
                                .deleteStylePromptPreviewImages(p.id);
                          }
                        }
                        if (mounted) setState(() => busy = false);
                      }
                    },
              child: Text(busy ? '…' : t['import']!))
        ]));
  }
}

class _StylePreviewCover extends StatelessWidget {
  final StylePromptPreset preset;
  const _StylePreviewCover({required this.preset});
  @override
  Widget build(BuildContext context) {
    final t = styleLibraryText(
        context.select<AppState, String>((s) => s.settings.language));
    final images = preset.previewImages;
    final index = preset.coverIndex;
    if (index < 0) return const SizedBox.shrink();
    final coverCacheWidth = (96 * MediaQuery.devicePixelRatioOf(context))
        .round()
        .clamp(96, 384);
    return SizedBox(
        width: 96,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Semantics(
              button: true,
              label: '${t['images']}: ${preset.name} · ${index + 1}/${images.length}',
              child: InkWell(
                key: ValueKey('style-preview-${preset.id}-$index'),
                onTap: () => showGalleryImagePreview(context,
                    initialIndex: index,
                    images: images.map((im) => imageFile(File(im.filePath), fit: BoxFit.contain)).toList()),
                child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 44, maxHeight: 144),
                    child: ClipRRect(
                        borderRadius: BorderRadius.circular(6),
                        child: imageFile(File(images[index].filePath),
                            width: 96,
                            cacheWidth: coverCacheWidth,
                            fit: BoxFit.contain,
                            gaplessPlayback: true,
                            errorBuilder: (_, __, ___) => const SizedBox(
                                width: 96, height: 64,
                                child: Icon(Icons.broken_image_outlined))))),
              )),
          Text('${t['images']} · ${images.length}', style: Theme.of(context).textTheme.bodySmall),
        ]));
  }
}
