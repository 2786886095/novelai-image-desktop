import '../i18n/style_library_text.dart';
import '../ui/compact_workbench.dart';
import '../images/image_file_access.dart';
import '../images/coordinated_file_image.dart';
import '../images/memory_image_cache.dart';
import 'prompt_skill_selector.dart';
import '../ui/global_typography.dart';
import '../ui/zoomable_image.dart';
import '../ui/studio_dropdown.dart';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../batch/batch_redraw_controller.dart';
import '../batch/batch_redraw_models.dart';
import '../i18n/app_locales.dart';
import '../models/nai_models.dart';
import '../references/reference_presets.dart';
import '../state/app_state.dart';
import '../ui/quality_preset_control.dart';
import '../ui/custom_size_presets.dart';
import '../ui/studio_shell.dart';
import '../ui/studio_theme.dart';
import 'generate_screen.dart';

(int, int) _batchOutputSize(
  BatchRedrawProject project,
  BatchRedrawItem item,
) {
  final params = item.overrideParams ? item.params : project.globalParams;
  if (project.sizeMode == 'adaptive') {
    return adaptiveNaiImageSize(
      item.width,
      item.height,
      fallbackWidth: params.width,
      fallbackHeight: params.height,
    );
  }
  if (project.sizeMode == 'perImage' &&
      item.outputWidth != null &&
      item.outputHeight != null &&
      isValidBatchNaiSize(item.outputWidth!, item.outputHeight!)) {
    return (item.outputWidth!, item.outputHeight!);
  }
  return (params.width, params.height);
}

String _batchSizePath(BatchRedrawProject project, BatchRedrawItem item) {
  final output = _batchOutputSize(project, item);
  return '${item.width}×${item.height} → ${output.$1}×${output.$2}';
}

Future<void> _previewBatchImage(BuildContext context, String path) async {
  if (path.isEmpty || !ImageFiles.keepVisible(path)) return;
  await showGalleryImagePreview(context,
      images: [imageFile(File(path), fit: BoxFit.contain)]);
}

class BatchRedrawScreen extends StatelessWidget {
  final VoidCallback? onBack;
  final BatchRedrawController? controller;
  const BatchRedrawScreen({super.key, this.onBack, this.controller});

  @override
  Widget build(BuildContext context) {
    final value = controller;
    if (value != null) {
      return ChangeNotifierProvider.value(
        value: value,
        child: _BatchBody(onBack: onBack),
      );
    }
    return ChangeNotifierProvider.value(
      value: context.read<AppState>().batchRedraw,
      child: _BatchBody(onBack: onBack),
    );
  }
}

class _BatchBody extends StatelessWidget {
  final VoidCallback? onBack;
  const _BatchBody({this.onBack});

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<BatchRedrawController>();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    final loadMessage = !controller.loaded || controller.restoring
        ? t('batch.loading') : controller.loadError;
    final toolbar = workbenchAppBar(context, AppBar(
        leading: onBack == null
            ? null
            : IconButton(
                tooltip: t('batch.backToTools'),
                onPressed: onBack,
                icon: const Icon(Icons.arrow_back),
              ),
        title: studioAppBarTitle(context, Text(t('batch.title'))),
      ));
    if (loadMessage != null) {
      return Scaffold(appBar: toolbar, body: Center(child: Text(loadMessage)));
    }
    return Scaffold(
      appBar: toolbar,
      body: Column(
        children: [
          _BatchStepBar(controller: controller),
          Expanded(
            child: switch (controller.step) {
              BatchRedrawStep.import => const _ImportStep(),
              BatchRedrawStep.params => const _ParamsStep(),
              BatchRedrawStep.prompts => const _PromptsStep(),
              BatchRedrawStep.generate => const _BatchGenerateStep(),
            },
          ),
          Material(
            color: Theme.of(context).colorScheme.surfaceContainerLow,
            child: SafeArea(
              top: false,
              child: Padding(
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                child: Row(
                  children: [
                    if (controller.busy || controller.queueRunning)
                      const Padding(
                        padding: EdgeInsets.only(right: 8),
                        child: SizedBox.square(
                          dimension: 15,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                      ),
                    Expanded(
                      child: Text(controller.displayStatus,
                          maxLines: 2, overflow: TextOverflow.ellipsis),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _BatchStepBar extends StatelessWidget {
  final BatchRedrawController controller;
  const _BatchStepBar({required this.controller});

  @override
  Widget build(BuildContext context) {
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    final labels = [
      mobileUiTextFor(language, 'batch.step.import'),
      mobileUiTextFor(language, 'batch.step.params'),
      mobileUiTextFor(language, 'batch.step.prompts'),
      mobileUiTextFor(language, 'batch.step.generate'),
    ];
    final theme = Theme.of(context);
    return Material(
      color: theme.colorScheme.surface,
      elevation: 0,
      child: SafeArea(
        top: false,
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
          child: LayoutBuilder(
            builder: (context, constraints) {
              final compact = constraints.maxWidth < 560;
              final chips = [
                for (var index = 0; index < labels.length; index++)
                  _BatchStepChip(
                    index: index,
                    label: labels[index],
                    selected: controller.step.index == index,
                    compact: compact,
                    onPressed: () =>
                        controller.setStep(BatchRedrawStep.values[index]),
                  ),
              ];
              if (!compact) {
                return Row(
                  children: [
                    for (var index = 0; index < chips.length; index++) ...[
                      if (index > 0) const SizedBox(width: 8),
                      Expanded(child: chips[index]),
                    ],
                  ],
                );
              }
              return SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (var index = 0; index < chips.length; index++) ...[
                      if (index > 0) const SizedBox(width: 8),
                      SizedBox(width: 112, child: chips[index]),
                    ],
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _BatchStepChip extends StatelessWidget {
  final int index;
  final String label;
  final bool selected;
  final bool compact;
  final VoidCallback onPressed;

  const _BatchStepChip({
    required this.index,
    required this.label,
    required this.selected,
    required this.compact,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Material(
      color:
          selected ? colors.primaryContainer : colors.surfaceContainerHighest,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onPressed,
        child: Padding(
          padding: EdgeInsets.symmetric(
            horizontal: compact ? 10 : 14,
            vertical: 10,
          ),
          child: Row(
            mainAxisAlignment:
                compact ? MainAxisAlignment.start : MainAxisAlignment.center,
            children: [
              CircleAvatar(
                radius: 14,
                backgroundColor: selected ? colors.primary : colors.surface,
                foregroundColor:
                    selected ? colors.onPrimary : colors.onSurfaceVariant,
                child: Text('${index + 1}',
                    style: const TextStyle(
                        fontSize: 12, fontWeight: FontWeight.w800)),
              ),
              const SizedBox(width: 8),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: selected
                        ? colors.onPrimaryContainer
                        : colors.onSurfaceVariant,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ImportStep extends StatelessWidget {
  const _ImportStep();

  Future<void> _pick(BuildContext context) async {
    final files = await ImagePicker().pickMultiImage();
    if (files.isEmpty || !context.mounted) return;
    final error = await context
        .read<BatchRedrawController>()
        .addImages(files.map((file) => file.path).toList());
    if (error != null && context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(error)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<BatchRedrawController>();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    final project = controller.project;
    return StudioContent(
      maxWidth: 980,
      child: ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 100),
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: controller.reset,
                icon: const Icon(Icons.note_add_outlined),
                label: Text(t('batch.newProject')),
              ),
              OutlinedButton.icon(
                onPressed: controller.exportJson,
                icon: const Icon(Icons.save_alt),
                label: Text(t('batch.saveJson')),
              ),
              OutlinedButton.icon(
                onPressed: controller.importJson,
                icon: const Icon(Icons.file_open_outlined),
                label: Text(t('batch.importJson')),
              ),
            ],
          ),
          const SizedBox(height: 12),
          TextFormField(
            key: ValueKey('$language:${project.groupName}'),
            initialValue: controller.displayGroupName,
            decoration: InputDecoration(
              labelText: t('batch.projectName'),
              border: const OutlineInputBorder(),
            ),
            onChanged: (value) {
              project.groupName = value;
              controller.changed();
            },
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: () => _pick(context),
            icon: const Icon(Icons.collections_outlined),
            label: Text(t('batch.importImages')),
          ),
          const SizedBox(height: 12),
          for (final item in project.items)
            Card(
              child: ListTile(
                leading: SizedBox.square(
                  dimension: 58,
                  child: _BatchImage(item: item, output: false),
                ),
                title: Text(item.name,
                    maxLines: 1, overflow: TextOverflow.ellipsis),
                subtitle: Text(_batchSizePath(project, item)),
                trailing: PopupMenuButton<String>(
                  key: ValueKey('batch-input-actions-${item.id}'),
                  enabled: !controller.editing && !controller.busy && !controller.queueRunning,
                  tooltip: MaterialLocalizations.of(context).showMenuTooltip,
                  onSelected:(action){
                    if(controller.editing || controller.busy || controller.queueRunning) return;
                    if(action=='up' || action=='down'){controller.moveInput(item.id,action=='up'?-1:1);return;}
                    if(action=='remove' && project.items.remove(item)) controller.changed(t('batch.removedImage'));
                  },
                  itemBuilder:(_)=>[
                    PopupMenuItem(value:'up',enabled:project.items.first!=item,child:Text(styleLibraryText(language)['moveUp']!)),
                    PopupMenuItem(value:'down',enabled:project.items.last!=item,child:Text(styleLibraryText(language)['moveDown']!)),
                    PopupMenuItem(value:'remove',child:Text(t('common.remove'))),
                  ],
                ),
              ),
            ),
          if (project.items.isNotEmpty)
            FilledButton.tonal(
              onPressed: () => controller.setStep(BatchRedrawStep.params),
              child: Text(mobileUiFormatFor(language, 'batch.nextParams',
                  {'count': project.items.length})),
            ),
        ],
      ),
    );
  }
}

class _ParamsStep extends StatelessWidget {
  const _ParamsStep();

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<BatchRedrawController>();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    final project = controller.project;
    final params = project.globalParams;
    return StudioContent(
      maxWidth: 880,
      child: ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 100),
        children: [
          Align(
            alignment: Alignment.centerRight,
            child: OutlinedButton.icon(
              onPressed: controller.syncCurrentParams,
              icon: const Icon(Icons.sync),
              label: Text(t('batch.syncParams')),
            ),
          ),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    t('batch.sizeMode.title'),
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 7,
                    runSpacing: 7,
                    children: [
                      ChoiceChip(
                        label: Text(t('batch.sizeMode.adaptive')),
                        selected: project.sizeMode == 'adaptive',
                        onSelected: (_) {
                          project.sizeMode = 'adaptive';
                          controller.changed();
                        },
                      ),
                      ChoiceChip(
                        label: Text(t('batch.sizeMode.custom')),
                        selected: project.sizeMode == 'custom',
                        onSelected: (_) {
                          project.sizeMode = 'custom';
                          controller.changed();
                        },
                      ),
                      ChoiceChip(
                        label: Text(t('batch.sizeMode.perImage')),
                        selected: project.sizeMode == 'perImage',
                        onSelected: (_) {
                          if (project.sizeBulk.trim().isEmpty) {
                            controller.createPerImageSizeTemplate();
                          } else {
                            project.sizeMode = 'perImage';
                            controller.changed();
                          }
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 7),
                  Text(
                    project.sizeMode == 'adaptive'
                        ? t('batch.sizeMode.adaptiveDesc')
                        : project.sizeMode == 'custom'
                            ? mobileUiFormatFor(
                                language,
                                'batch.sizeMode.customDesc',
                                {'size': '${params.width}×${params.height}'},
                              )
                            : t('batch.sizeMode.perImageDesc'),
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  if (project.sizeMode == 'perImage') ...[
                    const SizedBox(height: 10),
                    _PerImageSizeEditor(
                      controller: controller,
                      language: language,
                    ),
                  ],
                ],
              ),
            ),
          ),
          Card(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final selector = StudioDropdownButton<int>(
                    value: normalizeBatchRedrawCandidateCount(
                        project.candidateCount),
                    isExpanded: constraints.maxWidth < 430,
                    onChanged: controller.queueRunning
                        ? null
                        : (value) {
                            if (value == null) return;
                            project.candidateCount = value;
                            controller.changed();
                          },
                    items: [
                      for (var count = 1;
                          count <= maxBatchRedrawCandidates;
                          count++)
                        DropdownMenuItem(
                          value: count,
                          child: Text('$count ${t('batch.candidateUnit')}'),
                        ),
                    ],
                  );
                  final description = Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(
                        Icons.filter_none_rounded,
                        color: Theme.of(context).colorScheme.primary,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              t('batch.candidateCount'),
                              style: Theme.of(context).textTheme.titleSmall,
                            ),
                            const SizedBox(height: 3),
                            Text(
                              t('batch.candidateCountHint'),
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                    ],
                  );
                  if (constraints.maxWidth < 430) {
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        description,
                        const SizedBox(height: 10),
                        DropdownButtonHideUnderline(child: selector),
                      ],
                    );
                  }
                  return Row(
                    children: [
                      Expanded(child: description),
                      const SizedBox(width: 12),
                      selector,
                    ],
                  );
                },
              ),
            ),
          ),
          _BatchParamsEditor(
            title: t('batch.globalParams'),
            params: params,
            initiallyExpanded: true,
            onCustomSizeSelected: () => project.sizeMode = 'custom',
            onChanged: controller.changed,
          ),
          const SizedBox(height: 8),
          _BatchSlider(
            label: t('batch.globalStrength'),
            value: project.globalStrength,
            min: 0.05,
            max: 1,
            divisions: 95,
            onChanged: (value) {
              project.globalStrength = value;
              controller.changed();
            },
          ),
          TextFormField(
            initialValue: project.globalStyle,
            minLines: 2,
            maxLines: 5,
            decoration: InputDecoration(
              labelText: t('batch.globalStyle'),
              border: const OutlineInputBorder(),
            ),
            onChanged: (value) {
              project.globalStyle = value;
              controller.changed();
            },
          ),
          const SizedBox(height: 10),
          TextFormField(
            initialValue: project.globalNegative,
            minLines: 2,
            maxLines: 5,
            decoration: InputDecoration(
              labelText: t('batch.globalNegative'),
              border: const OutlineInputBorder(),
            ),
            onChanged: (value) {
              project.globalNegative = value;
              controller.changed();
            },
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(t('batch.reuseMainReferences')),
            subtitle:
                Text(mobileUiFormatFor(language, 'generate.referenceSubtitle', {
              'vibe': controller.app.extras.vibeImages.length,
              'precise': controller.app.extras.preciseReferences.length
            })),
            value: project.reuseMainReferences,
            onChanged: (value) {
              project.reuseMainReferences = value;
              controller.changed();
            },
          ),
          if (!project.reuseMainReferences) ...[
            OutlinedButton.icon(
              onPressed: controller.copyMainReferences,
              icon: const Icon(Icons.content_copy_outlined),
              label: Text(t('batch.copyMainReferences')),
            ),
            const SizedBox(height: 8),
            const _BatchReferenceEditor(),
          ],
          FilledButton.tonal(
            onPressed: project.items.isEmpty
                ? null
                : () {
                    if (project.sizeMode == 'perImage' &&
                        !controller.applyPerImageSizes()) {
                      return;
                    }
                    controller.setStep(BatchRedrawStep.prompts);
                  },
            child: Text(t('batch.nextPrompts')),
          ),
        ],
      ),
    );
  }
}

class _BatchReferenceEditor extends StatelessWidget {
  const _BatchReferenceEditor();

  Future<void> _pick(
    BuildContext context, {
    required bool precise,
  }) async {
    final image = await ImagePicker()
        .pickImage(source: ImageSource.gallery, imageQuality: 100);
    if (image == null || !context.mounted) return;
    final error = await context
        .read<BatchRedrawController>()
        .addReference(image.path, precise: precise);
    if (error != null && context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(error)));
    }
  }

  Future<void> _openPresets(
    BuildContext context, {
    ReferencePresetKind? kind,
  }) =>
      showReferencePresetLibrary(
        context,
        allowedKind: kind,
        onApplyPreset: context.read<BatchRedrawController>().addReferencePreset,
      );

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<BatchRedrawController>();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    final project = controller.project;
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      childrenPadding: EdgeInsets.zero,
      title: Text(t('batch.projectReferences')),
      subtitle: Text(
        mobileUiFormatFor(language, 'generate.referenceSubtitle', {
          'vibe': project.vibeImages.length,
          'precise': project.preciseReferences.length
        }),
      ),
      children: [
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: () => _openPresets(context),
            icon: const Icon(Icons.collections_bookmark_outlined),
            label: Text(t('referencePresets.title')),
          ),
        ),
        const SizedBox(height: 8),
        if (!project.globalParams.supportsVibeTransfer)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () {
                project.globalParams.model = project.globalParams.v45VibeModel;
                controller.changed();
              },
              child: Text(t('generate.switchVibeModel')),
            ),
          ),
        for (var index = 0; index < project.vibeImages.length; index++)
          _BatchVibeRow(index: index),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: () => _pick(context, precise: false),
            icon: const Icon(Icons.add_photo_alternate_outlined),
            label: Text(t('generate.addVibe')),
          ),
        ),
        const Divider(height: 24),
        Align(
          alignment: Alignment.centerLeft,
          child: Text(t('generate.preciseReference')),
        ),
        for (var index = 0; index < project.preciseReferences.length; index++)
          _BatchPreciseRow(index: index),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: () => _pick(context, precise: true),
            icon: const Icon(Icons.person_search_outlined),
            label: Text(t('generate.addPrecise')),
          ),
        ),
      ],
    );
  }
}

class _BatchReferencePreview extends StatelessWidget {
  final String base64;
  const _BatchReferencePreview({required this.base64});

  @override
  Widget build(BuildContext context) {
    final bytes = MemoryImageBytesCache.decodeBase64(base64);
    return ClipRRect(
      borderRadius: BorderRadius.circular(6),
      child: SizedBox.square(
        dimension: 64,
        child: bytes == null
            ? const Icon(Icons.broken_image_outlined)
            : Image.memory(
                bytes,
                fit: BoxFit.cover,
                cacheWidth: 160,
                filterQuality: FilterQuality.low,
                gaplessPlayback: true,
              ),
      ),
    );
  }
}

class _BatchVibeRow extends StatelessWidget {
  final int index;
  const _BatchVibeRow({required this.index});

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<BatchRedrawController>();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    final item = controller.project.vibeImages[index];
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _BatchReferencePreview(base64: item.base64),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              children: [
                _BatchSlider(
                  label: t('generate.infoExtracted'),
                  value: item.infoExtracted,
                  min: 0,
                  max: 1,
                  divisions: 20,
                  onChanged: (value) => controller.updateVibeReference(
                    index,
                    infoExtracted: value,
                  ),
                ),
                _BatchSlider(
                  label: t('generate.referenceStrength'),
                  value: item.strength,
                  min: 0,
                  max: 1,
                  divisions: 20,
                  onChanged: (value) => controller.updateVibeReference(
                    index,
                    strength: value,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: t('common.remove'),
            onPressed: () => controller.removeVibeReference(index),
            icon: const Icon(Icons.close),
          ),
        ],
      ),
    );
  }
}

class _BatchPreciseRow extends StatelessWidget {
  final int index;
  const _BatchPreciseRow({required this.index});

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<BatchRedrawController>();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    final item = controller.project.preciseReferences[index];
    final v5 = controller.project.globalParams.isV5;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _BatchReferencePreview(base64: item.base64),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              children: [
                StudioDropdownButtonFormField<String>(
                  value: item.type,
                  isExpanded: true,
                  decoration:
                      InputDecoration(labelText: t('generate.referenceType')),
                  items: [
                    DropdownMenuItem(
                        value: 'character',
                        child: Text(t('generate.refType.character'))),
                    DropdownMenuItem(
                        value: 'style',
                        child: Text(t('generate.refType.style'))),
                    DropdownMenuItem(
                      value: 'character&style',
                      child: Text(t('generate.refType.both')),
                    ),
                    for (final type in ['costume','character_mainoutfit','character&style_anyoutfit'])
                      if (v5 || item.type == type) DropdownMenuItem(value: type, child: Text(t('generate.refType.$type'))),
                  ],
                  onChanged: (value) => value == null
                      ? null
                      : controller.updatePreciseReference(index, type: value),
                ),
                _BatchSlider(
                  label: t('generate.referenceStrength'),
                  value: item.strength.clamp(0, v5 ? 5 : 1).toDouble(),
                  min: 0,
                  max: v5 ? 5 : 1,
                  divisions: 20,
                  onChanged: (value) => controller.updatePreciseReference(
                    index,
                    strength: value,
                  ),
                ),
                if (!v5) _BatchSlider(
                  label: t('generate.fidelityLabel'),
                  value: item.fidelity,
                  min: 0,
                  max: 1,
                  divisions: 20,
                  onChanged: (value) => controller.updatePreciseReference(
                    index,
                    fidelity: value,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: t('common.remove'),
            onPressed: () => controller.removePreciseReference(index),
            icon: const Icon(Icons.close),
          ),
        ],
      ),
    );
  }
}

class _PerImageSizeEditor extends StatefulWidget {
  final BatchRedrawController controller;
  final String language;

  const _PerImageSizeEditor({
    required this.controller,
    required this.language,
  });

  @override
  State<_PerImageSizeEditor> createState() => _PerImageSizeEditorState();
}

class _PerImageSizeEditorState extends State<_PerImageSizeEditor> {
  late final TextEditingController _text;
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _text = TextEditingController(text: widget.controller.project.sizeBulk);
  }

  @override
  void didUpdateWidget(covariant _PerImageSizeEditor oldWidget) {
    super.didUpdateWidget(oldWidget);
    final value = widget.controller.project.sizeBulk;
    if (!_focus.hasFocus && _text.text != value) {
      _text.value = TextEditingValue(
        text: value,
        selection: TextSelection.collapsed(offset: value.length),
      );
    }
  }

  @override
  void dispose() {
    _focus.dispose();
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    String t(String key) => mobileUiTextFor(widget.language, key);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: _text,
          focusNode: _focus,
          minLines: 4,
          maxLines: 10,
          keyboardType: TextInputType.multiline,
          decoration: InputDecoration(
            labelText: t('batch.sizeMode.perImageInput'),
            hintText: t('batch.sizeMode.perImagePlaceholder'),
            alignLabelWithHint: true,
            border: const OutlineInputBorder(),
          ),
          onChanged: (value) {
            widget.controller.project.sizeBulk = value;
            widget.controller.changed();
          },
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          alignment: WrapAlignment.end,
          children: [
            OutlinedButton.icon(
              onPressed: () {
                final value = widget.controller.createPerImageSizeTemplate();
                _text.value = TextEditingValue(
                  text: value,
                  selection: TextSelection.collapsed(offset: value.length),
                );
              },
              icon: const Icon(Icons.view_list_outlined),
              label: Text(t('batch.sizeMode.perImageTemplate')),
            ),
            FilledButton.tonalIcon(
              onPressed: () {
                FocusManager.instance.primaryFocus?.unfocus();
                widget.controller.applyPerImageSizes();
              },
              icon: const Icon(Icons.done_all_rounded),
              label: Text(t('batch.sizeMode.perImageApply')),
            ),
          ],
        ),
      ],
    );
  }
}

class _PromptsStep extends StatelessWidget {
  const _PromptsStep();

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<BatchRedrawController>();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    final project = controller.project;
    return ListView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 100),
      children: [
        PromptSkillSelector(model:project.aiTemplateVersion??controller.app.settings.reversePromptTemplateVersion,edition:project.aiSkillVersion??((project.aiTemplateVersion??controller.app.settings.reversePromptTemplateVersion)=='v4.5'?'1.0.0':controller.app.settings.reversePromptSkillVersion),language:language,onChanged:controller.busy?null:(model,edition){project.aiTemplateVersion=model;project.aiSkillVersion=edition;controller.changed();}),
        const SizedBox(height:12),
        StudioDropdownButtonFormField<ReversePromptMode>(
          value: project.aiMode,
          decoration: InputDecoration(
            labelText: t('batch.aiMode'),
            border: const OutlineInputBorder(),
          ),
          items: ReversePromptMode.values
              .map((mode) => DropdownMenuItem(
                  value: mode, child: Text(t('promptMode.${mode.value}'))))
              .toList(),
          onChanged: controller.busy?null:(value) {
            if (value == null) return;
            project.aiMode = value;
            controller.changed();
          },
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: FilledButton.tonalIcon(
                onPressed:
                    controller.busy ? null : controller.reverseMissingPrompts,
                icon: const Icon(Icons.visibility_outlined),
                label: Text(t('batch.reverseMissing')),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton(
                onPressed: controller.applyBulkPrompts,
                child: Text(t('batch.applyBulk')),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        TextFormField(
          initialValue: project.promptBulk,
          minLines: 3,
          maxLines: 8,
          decoration: InputDecoration(
            labelText: t('batch.bulkPrompts'),
            border: const OutlineInputBorder(),
          ),
          onChanged: (value) {
            project.promptBulk = value;
            controller.changed();
          },
        ),
        const SizedBox(height: 10),
        for (final item in project.items) _BatchPromptCard(item: item),
        FilledButton.tonal(
          onPressed: project.items.isEmpty
              ? null
              : () => controller.setStep(BatchRedrawStep.generate),
          child: Text(t('batch.nextGenerate')),
        ),
      ],
    );
  }
}

class _BatchPromptCard extends StatelessWidget {
  final BatchRedrawItem item;
  const _BatchPromptCard({required this.item});

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<BatchRedrawController>();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    final project = controller.project;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(10),
        child: Column(
          children: [
            Row(
              children: [
                SizedBox.square(
                  dimension: 64,
                  child: _BatchImage(item: item, output: false),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(item.name,
                          maxLines: 2, overflow: TextOverflow.ellipsis),
                      const SizedBox(height: 3),
                      Text(
                        _batchSizePath(project, item),
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextFormField(
              initialValue: item.prompt,
              minLines: 3,
              maxLines: 7,
              decoration: InputDecoration(
                labelText: t('batch.itemPrompt'),
                border: const OutlineInputBorder(),
              ),
              onChanged: (value) {
                item.prompt = value;
                controller.changed();
              },
            ),
            _BatchSlider(
              label: t('batch.itemStrength'),
              value: item.strength ?? project.globalStrength,
              min: 0.05,
              max: 1,
              divisions: 95,
              onChanged: (value) {
                item.strength = value;
                controller.changed();
              },
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(t('batch.itemParams')),
              value: item.overrideParams,
              onChanged: (value) {
                item.overrideParams = value;
                if (value) item.params = project.globalParams.copy();
                controller.changed();
              },
            ),
            if (item.overrideParams)
              _BatchParamsEditor(
                title: t('batch.itemParamsTitle'),
                params: item.params,
                onChanged: controller.changed,
              ),
          ],
        ),
      ),
    );
  }
}

class _BatchGenerateStep extends StatelessWidget {
  const _BatchGenerateStep();

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<BatchRedrawController>();
    final project = controller.project;
    final selected = controller.selected;
    final pending = project.items
        .where((item) => item.candidates.isEmpty && item.outputPath.isEmpty)
        .toList();
    final quoteTargets = selected.isNotEmpty ? selected : pending;
    final width = MediaQuery.sizeOf(context).width;
    final columns = width >= 1180
        ? 5
        : width >= 840
            ? 4
            : width >= 560
                ? 3
                : 2;
    final done = project.items
        .where((item) => item.status == BatchItemStatus.done)
        .length;
    final failed = project.items
        .where((item) => item.status == BatchItemStatus.failed)
        .length;
    final generating = project.items
        .where((item) => item.status == BatchItemStatus.generating)
        .length;
    final ready =
        project.items.where((item) => item.prompt.trim().isNotEmpty).length;
    final progress = controller.queueTotal == 0
        ? null
        : controller.queueDone / controller.queueTotal;
    return ListView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 100),
      children: [
        _BatchGenerateConsole(
          quote: controller.quote(quoteTargets),
          balance: controller.app.account.anlasBalance,
          total: project.items.length,
          ready: ready,
          done: done,
          failed: failed,
          generating: generating,
          queueRunning: controller.queueRunning,
          queuePaused: controller.queuePaused,
          queueDone: controller.queueDone,
          queueTotal: controller.queueTotal,
          progress: progress,
          pendingCount: pending.length,
          selectedCount: selected.length,
          candidateCount:
              normalizeBatchRedrawCandidateCount(project.candidateCount),
          onCandidateCountChanged: controller.queueRunning
              ? null
              : (value) {
                  project.candidateCount = value;
                  controller.changed();
                },
          onStartPending: controller.queueRunning || pending.isEmpty
              ? null
              : () => controller.startQueue(pending),
          onRetrySelected: controller.queueRunning || selected.isEmpty
              ? null
              : () => controller.startQueue(selected),
          onExportZip: project.items.any((item) =>
                  item.selectedCandidate?.outputPath.isNotEmpty == true ||
                  item.outputPath.isNotEmpty)
              ? () async {
                  final messenger = ScaffoldMessenger.of(context);
                  try {
                    await controller.exportZip();
                    messenger.showSnackBar(
                        SnackBar(content: Text(controller.status)));
                  } catch (error) {
                    messenger.showSnackBar(SnackBar(content: Text('$error')));
                  }
                }
              : null,
          onClearGenerated: controller.queueRunning ||
                  !project.items.any((item) =>
                      item.outputPath.isNotEmpty ||
                      item.candidates.isNotEmpty ||
                      item.status == BatchItemStatus.failed)
              ? null
              : () async {
                  final language = controller.app.settings.language;
                  final confirmed = await showDialog<bool>(
                    context: context,
                    builder: (dialogContext) => AlertDialog(
                      title: Text(mobileUiTextFor(
                          language, 'batch.clearGeneratedTitle')),
                      content: Text(mobileUiTextFor(
                          language, 'batch.clearGeneratedConfirm')),
                      actions: [
                        TextButton(
                          onPressed: () => Navigator.pop(dialogContext, false),
                          child:
                              Text(mobileUiTextFor(language, 'common.cancel')),
                        ),
                        FilledButton(
                          onPressed: () => Navigator.pop(dialogContext, true),
                          child: Text(mobileUiTextFor(
                              language, 'batch.clearGenerated')),
                        ),
                      ],
                    ),
                  );
                  if (confirmed != true || !context.mounted) return;
                  final messenger = ScaffoldMessenger.of(context);
                  await controller.clearGeneratedResults();
                  if (context.mounted) {
                    messenger.showSnackBar(
                        SnackBar(content: Text(controller.displayStatus)));
                  }
                },
          onTogglePause: controller.togglePause,
          onCancel: controller.cancelQueue,
        ),
        const SizedBox(height: 12),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: columns,
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            mainAxisExtent: width < 560 ? 360 : 390,
          ),
          itemCount: project.items.length,
          itemBuilder: (context, index) {
            final item = project.items[index];
            return _BatchResultTile(
              project: project,
              item: item,
              index: index,
              onTap: () {
                item.selected = !item.selected;
                controller.changed();
              },
              onSelected: (value) {
                item.selected = value ?? false;
                controller.changed();
              },
            );
          },
        ),
      ],
    );
  }
}

class _BatchGenerateConsole extends StatelessWidget {
  final int quote;
  final int? balance;
  final int total;
  final int ready;
  final int done;
  final int failed;
  final int generating;
  final bool queueRunning;
  final bool queuePaused;
  final int queueDone;
  final int queueTotal;
  final double? progress;
  final int pendingCount;
  final int selectedCount;
  final int candidateCount;
  final ValueChanged<int>? onCandidateCountChanged;
  final VoidCallback? onStartPending;
  final VoidCallback? onRetrySelected;
  final VoidCallback? onExportZip;
  final VoidCallback? onClearGenerated;
  final VoidCallback onTogglePause;
  final VoidCallback onCancel;

  const _BatchGenerateConsole({
    required this.quote,
    required this.balance,
    required this.total,
    required this.ready,
    required this.done,
    required this.failed,
    required this.generating,
    required this.queueRunning,
    required this.queuePaused,
    required this.queueDone,
    required this.queueTotal,
    required this.progress,
    required this.pendingCount,
    required this.selectedCount,
    required this.candidateCount,
    required this.onCandidateCountChanged,
    required this.onStartPending,
    required this.onRetrySelected,
    required this.onExportZip,
    required this.onClearGenerated,
    required this.onTogglePause,
    required this.onCancel,
  });

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    return Card(
      elevation: 0,
      color: colors.surfaceContainerLow,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(24),
        side: BorderSide(color: colors.outlineVariant),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(t('batch.results'),
                          style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: 3),
                      Text(
                          mobileUiFormatFor(language, 'batch.quoteBalance', {
                            'quote': quote,
                            'balance': balance ?? t('common.unknown')
                          }),
                          style: Theme.of(context).textTheme.bodySmall),
                    ],
                  ),
                ),
                Text(
                  '$done/$total',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        color: colors.primary,
                        fontWeight: FontWeight.w800,
                      ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            LinearProgressIndicator(value: progress),
            const SizedBox(height: 10),
            Wrap(
              spacing: 7,
              runSpacing: 7,
              children: [
                _BatchStatChip(label: t('batch.ready'), value: ready),
                _BatchStatChip(label: t('batch.done'), value: done),
                _BatchStatChip(label: t('batch.generating'), value: generating),
                _BatchStatChip(label: t('batch.failed'), value: failed),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                Container(
                  constraints: const BoxConstraints(
                    minHeight: 40,
                    maxWidth: 220,
                  ),
                  padding: const EdgeInsets.only(left: 12, right: 8),
                  decoration: BoxDecoration(
                    border: Border.all(color: colors.outlineVariant),
                    borderRadius: BorderRadius.circular(20),
                    color: colors.surface,
                  ),
                  child: Row(
                    children: [
                      Flexible(
                        child: Text(
                          t('batch.candidatesEachCompact'),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: Theme.of(context).textTheme.labelMedium,
                        ),
                      ),
                      const SizedBox(width: 7),
                      DropdownButtonHideUnderline(
                        child: StudioDropdownButton<int>(
                          value: candidateCount,
                          isDense: true,
                          onChanged: onCandidateCountChanged == null
                              ? null
                              : (value) {
                                  if (value != null) {
                                    onCandidateCountChanged!(value);
                                  }
                                },
                          items: [
                            for (var count = 1;
                                count <= maxBatchRedrawCandidates;
                                count++)
                              DropdownMenuItem(
                                value: count,
                                child: Text('$count'),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                FilledButton.icon(
                  onPressed: onStartPending,
                  icon: const Icon(Icons.playlist_play),
                  label: Text(mobileUiFormatFor(language,
                      'batch.generatePending', {'count': pendingCount})),
                ),
                FilledButton.tonalIcon(
                  onPressed: onRetrySelected,
                  icon: const Icon(Icons.refresh),
                  label: Text(mobileUiFormatFor(language, 'batch.retrySelected',
                      {'count': selectedCount})),
                ),
                OutlinedButton.icon(
                  onPressed: onExportZip,
                  icon: const Icon(Icons.archive_outlined),
                  label: Text(t('batch.exportZip')),
                ),
                OutlinedButton.icon(
                  onPressed: onClearGenerated,
                  icon: const Icon(Icons.delete_sweep_outlined),
                  label: Text(t('batch.clearGenerated')),
                ),
              ],
            ),
            if (queueRunning) ...[
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      mobileUiFormatFor(language, 'batch.queue',
                          {'done': queueDone, 'total': queueTotal}),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  IconButton.filledTonal(
                    tooltip: queuePaused
                        ? t('batch.resumeQueue')
                        : t('batch.pauseQueue'),
                    onPressed: onTogglePause,
                    icon: Icon(queuePaused ? Icons.play_arrow : Icons.pause),
                  ),
                  const SizedBox(width: 6),
                  IconButton.filled(
                    tooltip: t('batch.stopQueue'),
                    onPressed: onCancel,
                    icon: const Icon(Icons.stop),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _BatchStatChip extends StatelessWidget {
  final String label;
  final int value;
  const _BatchStatChip({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Chip(
      visualDensity: VisualDensity.compact,
      side: BorderSide(color: colors.outlineVariant),
      backgroundColor: colors.surface,
      label: Text('$label $value'),
    );
  }
}

class _BatchResultTile extends StatelessWidget {
  final BatchRedrawProject project;
  final BatchRedrawItem item;
  final int index;
  final VoidCallback onTap;
  final ValueChanged<bool?> onSelected;

  const _BatchResultTile({
    required this.project,
    required this.item,
    required this.index,
    required this.onTap,
    required this.onSelected,
  });

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => mobileUiTextFor(language, key);
    final statusColor = switch (item.status) {
      BatchItemStatus.done => Colors.green,
      BatchItemStatus.failed => colors.error,
      BatchItemStatus.generating => colors.primary,
      BatchItemStatus.pending => colors.outline,
    };
    final statusLabel = switch (item.status) {
      BatchItemStatus.done => t('batch.statusDone'),
      BatchItemStatus.failed => t('batch.failed'),
      BatchItemStatus.generating => t('batch.generating'),
      BatchItemStatus.pending => item.prompt.trim().isEmpty
          ? t('batch.statusPendingPrompt')
          : t('batch.statusPending'),
    };
    final selectedCandidate = item.selectedCandidate;
    final selectedCandidateIndex = selectedCandidate == null
        ? 0
        : item.candidates.indexWhere(
                (candidate) => candidate.id == selectedCandidate.id) +
            1;
    return Card(
      clipBehavior: Clip.antiAlias,
      margin: EdgeInsets.zero,
      elevation: item.selected ? 2 : 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(
          color: item.selected ? colors.primary : colors.outlineVariant,
          width: item.selected ? 1.5 : 1,
        ),
      ),
      child: InkWell(
        onTap: onTap,
        child: Column(
          children: [
            Expanded(
              child: Stack(
                fit: StackFit.expand,
                children: [
                  ColoredBox(
                    color: colors.surfaceContainerHighest,
                    child: Padding(
                      padding: const EdgeInsets.all(6),
                      child: _BatchImage(item: item, output: true),
                    ),
                  ),
                  Positioned(
                    top: 6,
                    left: 6,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: colors.surface.withOpacity(0.88),
                        borderRadius: BorderRadius.circular(StudioRadii.pill),
                      ),
                      child: Checkbox(
                        visualDensity: VisualDensity.compact,
                        value: item.selected,
                        onChanged: onSelected,
                      ),
                    ),
                  ),
                  if (item.candidates.length > 1)
                    Positioned(
                      top: 8,
                      right: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: colors.primaryContainer.withOpacity(0.94),
                          borderRadius: BorderRadius.circular(StudioRadii.pill),
                        ),
                        child: Text(
                          '$selectedCandidateIndex/${item.candidates.length}',
                          style: TextStyle(
                            color: colors.onPrimaryContainer,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ),
                  Positioned(
                    right: 8,
                    bottom: 8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: statusColor.withOpacity(0.92),
                        borderRadius: BorderRadius.circular(StudioRadii.pill),
                      ),
                      child: Text(
                        statusLabel,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            if (item.candidates.length > 1)
              Container(
                height: 66,
                padding: const EdgeInsets.fromLTRB(8, 7, 8, 7),
                decoration: BoxDecoration(
                  color: colors.surfaceContainerLow,
                  border: Border(
                    top: BorderSide(color: colors.outlineVariant),
                  ),
                ),
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: item.candidates.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 7),
                  itemBuilder: (context, candidateIndex) {
                    final candidate = item.candidates[candidateIndex];
                    final active = candidate.id == selectedCandidate?.id;
                    return Tooltip(
                      message: mobileUiFormatFor(
                        language,
                        'batch.chooseCandidate',
                        {'index': candidateIndex + 1},
                      ),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(9),
                        onTap: () => context
                            .read<BatchRedrawController>()
                            .selectCandidate(item, candidate.id),
                        onLongPress: () =>
                            _previewBatchImage(context, candidate.outputPath),
                        child: Container(
                          width: 54,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(9),
                            border: Border.all(
                              color: active
                                  ? colors.primary
                                  : colors.outlineVariant,
                              width: active ? 2.5 : 1,
                            ),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              imageFile(
                                File(candidate.outputPath),
                                fit: BoxFit.cover,
                                cacheWidth: 160,
                                filterQuality: FilterQuality.low,
                                errorBuilder: (_, __, ___) =>
                                    const Icon(Icons.broken_image_outlined),
                              ),
                              if (active)
                                Align(
                                  alignment: Alignment.topRight,
                                  child: Container(
                                    margin: const EdgeInsets.all(3),
                                    padding: const EdgeInsets.all(2),
                                    decoration: BoxDecoration(
                                      shape: BoxShape.circle,
                                      color: colors.primary,
                                    ),
                                    child: Icon(Icons.check,
                                        size: 11, color: colors.onPrimary),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 7, 8, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text('#${index + 1}',
                          style: TextStyle(
                              color: colors.primary,
                              fontWeight: FontWeight.w800)),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          item.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    item.candidates.isEmpty
                        ? _batchSizePath(project, item)
                        : '${_batchSizePath(project, item)} · ${mobileUiFormatFor(language, 'batch.candidateBadge', {
                                'count': item.candidates.length
                              })}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _BatchImage extends StatelessWidget {
  final BatchRedrawItem item;
  final bool output;
  const _BatchImage({required this.item, required this.output});

  @override
  Widget build(BuildContext context) {
    final path = output
        ? (item.selectedCandidate?.outputPath ?? item.outputPath)
        : item.sourcePath;
    if (path.isNotEmpty && ImageFiles.keepVisible(path)) {
      return imageFile(
        File(path),
        fit: BoxFit.contain,
        cacheWidth: 480,
        filterQuality: FilterQuality.low,
      );
    }
    if (output && path.isEmpty && item.sourcePath.isNotEmpty) {
      return imageFile(File(item.sourcePath), fit: BoxFit.contain, cacheWidth: 480);
    }
    if ((!output || path.isEmpty) && item.base64.isNotEmpty) {
      final bytes = MemoryImageBytesCache.decodeBase64(item.base64);
      if (bytes != null) {
        return Image.memory(
          bytes,
          fit: BoxFit.contain,
          cacheWidth: 480,
          filterQuality: FilterQuality.low,
          gaplessPlayback: true,
        );
      }
    }
    return const ColoredBox(
      color: Colors.black12,
      child: Icon(Icons.broken_image_outlined),
    );
  }
}

class _BatchSlider extends StatelessWidget {
  final String label;
  final double value;
  final double min;
  final double max;
  final int divisions;
  final ValueChanged<double> onChanged;
  const _BatchSlider({
    required this.label,
    required this.value,
    required this.min,
    required this.max,
    required this.divisions,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) => Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [Text(label), Text(value.toStringAsFixed(2))],
          ),
          Slider(
            value: value.clamp(min, max),
            min: min,
            max: max,
            divisions: divisions,
            onChanged: onChanged,
          ),
        ],
      );
}

class _BatchParamsEditor extends StatelessWidget {
  final String title;
  final GenerateParams params;
  final VoidCallback onChanged;
  final VoidCallback? onCustomSizeSelected;
  final bool initiallyExpanded;

  const _BatchParamsEditor({
    required this.title,
    required this.params,
    required this.onChanged,
    this.onCustomSizeSelected,
    this.initiallyExpanded = false,
  });

  @override
  Widget build(BuildContext context) {
    final appState = context.read<AppState>();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    final customSizePresets = context.select<AppState, List<CustomSizePreset>>(
        (s) => s.settings.customSizePresets);
    String t(String key) => mobileUiTextFor(language, key);
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      childrenPadding: EdgeInsets.zero,
      initiallyExpanded: initiallyExpanded,
      title: Text(title),
      children: [
        StudioDropdownButtonFormField<String>(
          value: params.model,
          isExpanded: true,
          decoration: InputDecoration(
            labelText: t('batch.model'),
            border: const OutlineInputBorder(),
          ),
          items: naiModels
              .map((model) => DropdownMenuItem(
                    value: model.value,
                    child: Text(
                      localizedNaiOptionLabel(
                          language, model.value, model.label),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ))
              .toList(),
          onChanged: (value) {
            if (value == null) return;
            params.model = value;
            if (!params.isV5) {
              if (params.qualityPreset == 'light') {
                params.qualityPreset = 'standard';
              }
              params.transparentBackground = false;
              params.qualityToggle = params.qualityPreset != 'none';
            }
            onChanged();
          },
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: sizePresets
              .map((size) => ChoiceChip(
                    label: Text(localizedSizePresetLabel(
                        language, size.width, size.height, size.label)),
                    selected: params.width == size.width &&
                        params.height == size.height,
                    onSelected: (_) {
                      onCustomSizeSelected?.call();
                      params
                        ..width = size.width
                        ..height = size.height;
                      onChanged();
                    },
                  ))
              .toList(),
        ),
        const SizedBox(height: 8),
        CustomSizePresetsSection(
          currentWidth: params.width,
          currentHeight: params.height,
          language: language,
          presets: customSizePresets,
          onSelect: (width, height) {
            onCustomSizeSelected?.call();
            params
              ..width = width
              ..height = height;
            onChanged();
          },
          onSave: appState.saveCustomSizePreset,
          onDelete: appState.deleteCustomSizePreset,
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: _BatchNumberField(
                label: t('batch.width'),
                value: params.width,
                commitOnly: true,
                normalize: (value) => snapNaiDimensionWithinArea(
                  value,
                  params.height,
                  params.width,
                ),
                onChanged: (value) {
                  onCustomSizeSelected?.call();
                  params.width = value;
                  onChanged();
                },
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _BatchNumberField(
                label: t('batch.height'),
                value: params.height,
                commitOnly: true,
                normalize: (value) => snapNaiDimensionWithinArea(
                  value,
                  params.width,
                  params.height,
                ),
                onChanged: (value) {
                  onCustomSizeSelected?.call();
                  params.height = value;
                  onChanged();
                },
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Align(
          alignment: Alignment.centerLeft,
          child: Text(
            t('size.commitHint'),
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ),
        const SizedBox(height: 8),
        StudioDropdownButtonFormField<String>(
          value: params.sampler,
          isExpanded: true,
          decoration: InputDecoration(
            labelText: t('batch.sampler'),
            border: const OutlineInputBorder(),
          ),
          items: naiSamplers
              .map((sampler) => DropdownMenuItem(
                    value: sampler.value,
                    child: Text(localizedNaiOptionLabel(
                        language, sampler.value, sampler.label)),
                  ))
              .toList(),
          onChanged: (value) {
            if (value == null) return;
            params.sampler = value;
            onChanged();
          },
        ),
        _BatchSlider(
          label: 'Steps',
          value: params.steps.toDouble(),
          min: 1,
          max: 50,
          divisions: 49,
          onChanged: (value) {
            params.steps = value.round();
            onChanged();
          },
        ),
        _BatchSlider(
          label: 'CFG',
          value: params.cfgScale,
          min: 1,
          max: 10,
          divisions: 45,
          onChanged: (value) {
            params.cfgScale = value;
            onChanged();
          },
        ),
        _BatchSlider(
          label: 'CFG Rescale',
          value: params.cfgRescale,
          min: 0,
          max: 1,
          divisions: 100,
          onChanged: (value) {
            params.cfgRescale = value;
            onChanged();
          },
        ),
        if (params.supportsNoiseScheduleControl)
          StudioDropdownButtonFormField<String>(
            value: params.noiseSchedule,
            isExpanded: true,
            decoration: const InputDecoration(
              labelText: 'Noise Schedule',
              border: OutlineInputBorder(),
            ),
            items: naiNoiseSchedules
                .map((option) => DropdownMenuItem(
                      value: option.value,
                      child: Text(localizedNaiOptionLabel(
                          language, option.value, option.label)),
                    ))
                .toList(),
            onChanged: (value) {
              if (value == null) return;
              params.noiseSchedule = value;
              onChanged();
            },
          ),
        const SizedBox(height: 8),
        StudioDropdownButtonFormField<int>(
          value: params.ucPreset,
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'UC Preset',
            border: OutlineInputBorder(),
          ),
          items: ucPresets
              .map((option) => DropdownMenuItem(
                    value: int.parse(option.value),
                    child: Text(localizedNaiOptionLabel(
                        language, option.value, option.label)),
                  ))
              .toList(),
          onChanged: (value) {
            if (value == null) return;
            params.ucPreset = value;
            onChanged();
          },
        ),
        const SizedBox(height: 8),
        _BatchNumberField(
          label: t('batch.seed'),
          value: params.seedMode == 'random' ? 0 : params.seed,
          onChanged: (value) {
            params
              ..seed = value.clamp(0, 2147483647)
              ..seedMode = value > 0 ? 'fixed' : 'random';
            onChanged();
          },
        ),
        const SizedBox(height: 8),
        QualityPresetControl(
          language: language,
          model: params.model,
          value: params.qualityPreset,
          transparentBackground: params.transparentBackground,
          onChanged: (value) {
            params
              ..qualityPreset = value
              ..qualityToggle = value != 'none';
            onChanged();
          },
          onTransparentChanged: (value) {
            params.transparentBackground = value;
            onChanged();
          },
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Variety+'),
          value: params.variety,
          onChanged: (value) {
            params.variety = value;
            onChanged();
          },
        ),
        if (!params.isV4Plus) ...[
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('SMEA'),
            value: params.smea,
            onChanged: (value) {
              params.smea = value;
              if (!value) params.smeaDyn = false;
              onChanged();
            },
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('SMEA Dyn'),
            value: params.smeaDyn,
            onChanged: params.smea
                ? (value) {
                    params.smeaDyn = value;
                    onChanged();
                  }
                : null,
          ),
        ],
      ],
    );
  }
}

class _BatchNumberField extends StatefulWidget {
  final String label;
  final int value;
  final ValueChanged<int> onChanged;
  final bool commitOnly;
  final int Function(int value)? normalize;

  const _BatchNumberField({
    required this.label,
    required this.value,
    required this.onChanged,
    this.commitOnly = false,
    this.normalize,
  });

  @override
  State<_BatchNumberField> createState() => _BatchNumberFieldState();
}

class _BatchNumberFieldState extends State<_BatchNumberField> {
  late final TextEditingController controller;
  late final FocusNode focusNode;

  @override
  void initState() {
    super.initState();
    controller = TextEditingController(text: '${widget.value}');
    focusNode = FocusNode()..addListener(_finishAfterEditing);
  }

  @override
  void didUpdateWidget(covariant _BatchNumberField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!focusNode.hasFocus && controller.text != '${widget.value}') {
      controller.text = '${widget.value}';
    }
  }

  void _finishAfterEditing() {
    if (focusNode.hasFocus) return;
    if (widget.commitOnly) {
      final parsed = int.tryParse(controller.text);
      if (parsed != null) {
        final next = widget.normalize?.call(parsed) ?? parsed;
        controller.text = '$next';
        if (next != widget.value) widget.onChanged(next);
        return;
      }
    }
    if (controller.text != '${widget.value}') {
      controller.text = '${widget.value}';
    }
  }

  @override
  void dispose() {
    focusNode
      ..removeListener(_finishAfterEditing)
      ..dispose();
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => TextField(
        controller: controller,
        focusNode: focusNode,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(
          labelText: widget.label,
          border: const OutlineInputBorder(),
        ),
        onChanged: (raw) {
          if (widget.commitOnly) return;
          final next = int.tryParse(raw);
          if (next != null) widget.onChanged(next);
        },
        onSubmitted: (_) => focusNode.unfocus(),
      );
}
