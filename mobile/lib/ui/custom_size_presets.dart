import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/nai_models.dart';
import 'resolution_tiers.dart';
import 'studio_theme.dart';

typedef SaveCustomSizePresetCallback = Future<UpsertCustomSizePresetResult>
    Function({
  String? editId,
  String name,
  required int width,
  required int height,
});

typedef DeleteCustomSizePresetCallback = Future<void> Function(String id);

String _formatTemplate(String template, Map<String, Object> values) {
  var result = template;
  for (final entry in values.entries) {
    result = result.replaceAll('{${entry.key}}', '${entry.value}');
  }
  return result;
}

class CustomSizePresetsSection extends StatelessWidget {
  final int currentWidth;
  final int currentHeight;
  final String language;
  final List<CustomSizePreset> presets;
  final void Function(int width, int height) onSelect;
  final SaveCustomSizePresetCallback onSave;
  final DeleteCustomSizePresetCallback onDelete;
  final int? maxDimension;
  final Widget? leading;

  const CustomSizePresetsSection({
    super.key,
    required this.currentWidth,
    required this.currentHeight,
    required this.language,
    required this.presets,
    required this.onSelect,
    required this.onSave,
    required this.onDelete,
    this.maxDimension,
    this.leading,
  });

  void _showMessage(BuildContext context, String message) {
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _openEditor(
    BuildContext context, {
    CustomSizePreset? editing,
    CustomSizePreset? matchingCurrent,
  }) async {
    final text = customSizePresetTextFor(language);
    final result = await showDialog<UpsertCustomSizePresetResult>(
      context: context,
      builder: (dialogContext) => _CustomSizePresetEditorDialog(
        currentWidth: currentWidth,
        currentHeight: currentHeight,
        language: language,
        maxDimension: maxDimension,
        editing: editing,
        matchingCurrent: matchingCurrent,
        onSave: onSave,
        onError: () {
          if (context.mounted) {
            _showMessage(context, text.saveFailedToast);
          }
        },
      ),
    );
    if (result == null || !context.mounted) return;
    final label = result.preset?.displayLabel ??
        '${result.preset?.width ?? currentWidth}×${result.preset?.height ?? currentHeight}';
    final message = switch (result.status) {
      UpsertCustomSizePresetStatus.added =>
        _formatTemplate(text.savedToast, {'label': label}),
      UpsertCustomSizePresetStatus.updated =>
        _formatTemplate(text.updatedToast, {'label': label}),
      UpsertCustomSizePresetStatus.duplicate =>
        _formatTemplate(text.duplicateToast, {'label': label}),
      UpsertCustomSizePresetStatus.limit => _formatTemplate(
          text.limitToast,
          {'max': maxCustomSizePresets},
        ),
    };
    _showMessage(context, message);
  }

  Future<void> _handleDelete(
    BuildContext context,
    CustomSizePreset preset,
  ) async {
    final text = customSizePresetTextFor(language);
    try {
      await onDelete(preset.id);
      if (context.mounted) {
        _showMessage(
          context,
          _formatTemplate(text.removedToast, {'label': preset.displayLabel}),
        );
      }
    } catch (_) {
      if (context.mounted) {
        _showMessage(context, text.saveFailedToast);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = customSizePresetTextFor(language);
    final scheme = Theme.of(context).colorScheme;
    final matchingCurrent = presets
        .where((item) =>
            item.width == currentWidth && item.height == currentHeight)
        .firstOrNull;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: leading ??
                  Text(
                    presets.isEmpty
                        ? text.sectionTitle
                        : '${text.sectionTitle} (${presets.length})',
                    style: Theme.of(context).textTheme.labelMedium?.copyWith(
                          color: scheme.onSurfaceVariant,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
            ),
            const SizedBox(width: 8),
            TextButton.icon(
              key: const ValueKey('custom-size-save-trigger'),
              style: TextButton.styleFrom(
                visualDensity: VisualDensity.compact,
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                minimumSize: const Size(0, 32),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              onPressed: () => _openEditor(
                context,
                matchingCurrent: matchingCurrent,
              ),
              icon: Icon(
                matchingCurrent != null
                    ? Icons.edit_outlined
                    : Icons.bookmark_add_outlined,
                size: 16,
              ),
              label: Text(
                matchingCurrent != null ? text.editCurrent : text.saveCurrent,
              ),
            ),
          ],
        ),
        if (presets.isNotEmpty) ...[
          const SizedBox(height: 6),
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: presets.map((preset) {
              final active = preset.width == currentWidth &&
                  preset.height == currentHeight;
              final allowed = resolutionSizeAllowed(
                (width: preset.width, height: preset.height),
                maxDimension,
              );
              final bg = active
                  ? scheme.primaryContainer
                  : scheme.surfaceContainerHigh;
              final fg = active
                  ? scheme.onPrimaryContainer
                  : scheme.onSurface;
              final border = active ? scheme.primary : scheme.outlineVariant;
              final tooltip = allowed
                  ? preset.displayLabel
                  : '${preset.displayLabel} · ${_formatTemplate(text.exceedsMaxHint, {'max': maxDimension!})}';

              return Tooltip(
                message: tooltip,
                child: Opacity(
                  opacity: allowed ? 1 : 0.56,
                  child: Material(
                    key: ValueKey('custom-size-chip-${preset.id}'),
                    color: bg,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(StudioRadii.pill),
                      side: BorderSide(color: border),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        InkWell(
                          key: ValueKey('custom-size-apply-${preset.id}'),
                          onTap: allowed
                              ? () => onSelect(preset.width, preset.height)
                              : null,
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(10, 6, 6, 6),
                            child: Text(
                              preset.displayLabel,
                              style: Theme.of(context)
                                  .textTheme
                                  .labelMedium
                                  ?.copyWith(
                                    color: fg,
                                    fontWeight: active
                                        ? FontWeight.w600
                                        : FontWeight.w500,
                                  ),
                            ),
                          ),
                        ),
                        InkWell(
                          key: ValueKey('custom-size-edit-${preset.id}'),
                          onTap: () => _openEditor(context, editing: preset),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 4,
                              vertical: 6,
                            ),
                            child: Icon(
                              Icons.edit_outlined,
                              size: 14,
                              color: fg.withOpacity(0.78),
                              semanticLabel: '${text.edit} ${preset.displayLabel}',
                            ),
                          ),
                        ),
                        InkWell(
                          key: ValueKey('custom-size-delete-${preset.id}'),
                          onTap: () => _handleDelete(context, preset),
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(4, 6, 8, 6),
                            child: Icon(
                              Icons.close_rounded,
                              size: 15,
                              color: fg.withOpacity(0.78),
                              semanticLabel:
                                  '${text.remove} ${preset.displayLabel}',
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
        ],
      ],
    );
  }
}

class _CustomSizePresetEditorDialog extends StatefulWidget {
  final int currentWidth;
  final int currentHeight;
  final String language;
  final int? maxDimension;
  final CustomSizePreset? editing;
  final CustomSizePreset? matchingCurrent;
  final SaveCustomSizePresetCallback onSave;
  final VoidCallback onError;

  const _CustomSizePresetEditorDialog({
    required this.currentWidth,
    required this.currentHeight,
    required this.language,
    required this.onSave,
    required this.onError,
    this.maxDimension,
    this.editing,
    this.matchingCurrent,
  });

  @override
  State<_CustomSizePresetEditorDialog> createState() =>
      _CustomSizePresetEditorDialogState();
}

class _CustomSizePresetEditorDialogState
    extends State<_CustomSizePresetEditorDialog> {
  late final int _snappedWidth;
  late final int _snappedHeight;
  late final TextEditingController _nameController;
  late final TextEditingController _widthController;
  late final TextEditingController _heightController;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final editing = widget.editing;
    final (snappedW, snappedH) = editing != null
        ? (editing.width, editing.height)
        : fitNaiImageSize(widget.currentWidth, widget.currentHeight);
    _snappedWidth = snappedW;
    _snappedHeight = snappedH;
    _nameController = TextEditingController(
      text: editing?.name ?? widget.matchingCurrent?.name ?? '',
    );
    _widthController = TextEditingController(text: '$snappedW');
    _heightController = TextEditingController(text: '$snappedH');
  }

  @override
  void dispose() {
    _nameController.dispose();
    _widthController.dispose();
    _heightController.dispose();
    super.dispose();
  }

  (int, int) _resolvedPreviewSize() {
    final parsedW = int.tryParse(_widthController.text.trim());
    final parsedH = int.tryParse(_heightController.text.trim());
    return fitNaiImageSize(
      parsedW != null && parsedW > 0 ? parsedW : _snappedWidth,
      parsedH != null && parsedH > 0 ? parsedH : _snappedHeight,
    );
  }

  Future<void> _submit() async {
    if (_saving) return;
    final (previewW, previewH) = _resolvedPreviewSize();
    setState(() => _saving = true);
    try {
      final result = await widget.onSave(
        editId: widget.editing?.id,
        name: _nameController.text,
        width: previewW,
        height: previewH,
      );
      if (!mounted) return;
      Navigator.of(context).pop(result);
    } catch (_) {
      if (mounted) {
        setState(() => _saving = false);
      }
      widget.onError();
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = customSizePresetTextFor(widget.language);
    final parsedW = int.tryParse(_widthController.text.trim());
    final parsedH = int.tryParse(_heightController.text.trim());
    final (previewW, previewH) = _resolvedPreviewSize();
    final needsSnap = parsedW != previewW || parsedH != previewH;
    final exceedsLimit = widget.maxDimension != null &&
        !resolutionSizeAllowed(
          (width: previewW, height: previewH),
          widget.maxDimension,
        );
    final mp = (previewW * previewH / 1000000).toStringAsFixed(3);

    return AlertDialog(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(StudioRadii.dialog),
      ),
      title: Text(widget.editing != null ? text.editPresetTitle : text.addPreset),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              key: const ValueKey('custom-size-name-input'),
              controller: _nameController,
              maxLength: maxCustomSizePresetNameLength,
              textInputAction: TextInputAction.next,
              decoration: InputDecoration(
                labelText: text.nameLabel,
                hintText: text.namePlaceholder,
                border: const OutlineInputBorder(),
                counterText: '',
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const ValueKey('custom-size-width-input'),
                    controller: _widthController,
                    keyboardType: TextInputType.number,
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                    ],
                    decoration: InputDecoration(
                      labelText: text.widthLabel,
                      border: const OutlineInputBorder(),
                    ),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 8),
                  child: Text('×'),
                ),
                Expanded(
                  child: TextField(
                    key: const ValueKey('custom-size-height-input'),
                    controller: _heightController,
                    keyboardType: TextInputType.number,
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                    ],
                    decoration: InputDecoration(
                      labelText: text.heightLabel,
                      border: const OutlineInputBorder(),
                    ),
                    onChanged: (_) => setState(() {}),
                    onSubmitted: (_) => _submit(),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              needsSnap
                  ? '${text.alignedPreview} $previewW×$previewH · $mp MP'
                  : '$previewW × $previewH · $mp MP',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            if (exceedsLimit) ...[
              const SizedBox(height: 4),
              Text(
                _formatTemplate(
                  text.exceedsMaxHint,
                  {'max': widget.maxDimension!},
                ),
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: Theme.of(context).colorScheme.error,
                    ),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _saving ? null : () => Navigator.of(context).pop(),
          child: Text(text.cancel),
        ),
        FilledButton(
          key: const ValueKey('custom-size-confirm-save'),
          onPressed: _saving ? null : _submit,
          child: Text(text.save),
        ),
      ],
    );
  }
}
