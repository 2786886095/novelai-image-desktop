import 'dart:io';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';

import '../images/coordinated_file_image.dart';
import '../models/nai_models.dart';
import '../services/style_prompt_segments.dart';
import 'studio_theme.dart';

class StylePromptComposer extends StatefulWidget {
  final String value;
  final List<StylePromptPreset> presets;
  final List<StylePromptSegment>? segments;
  final String? language;
  final ValueChanged<String> onChanged;

  const StylePromptComposer({
    super.key,
    required this.value,
    required this.presets,
    this.segments,
    required this.language,
    required this.onChanged,
  });

  @override
  State<StylePromptComposer> createState() => _StylePromptComposerState();
}

class _StylePromptComposerState extends State<StylePromptComposer> {
  final Map<String, bool> _expanded = {};
  bool _looseExpanded = false;
  String? _activeWeightKey;
  late List<StylePromptSegment> _segments;

  @override
  void initState() {
    super.initState();
    _segments = widget.segments ??
        parseStylePromptSegments(widget.value, widget.presets);
  }

  @override
  void didUpdateWidget(covariant StylePromptComposer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.segments != null) {
      _segments = widget.segments!;
    } else if (oldWidget.segments != null ||
        oldWidget.value != widget.value ||
        !identical(oldWidget.presets, widget.presets) ||
        oldWidget.presets.length != widget.presets.length) {
      _segments = parseStylePromptSegments(widget.value, widget.presets);
    }
  }

  void _toggleSelect(String key) {
    setState(() => _activeWeightKey = _activeWeightKey == key ? null : key);
  }

  @override
  Widget build(BuildContext context) {
    final segments = _segments;
    if (segments.isEmpty) return const SizedBox.shrink();

    final ui = styleComposerCopy(widget.language);
    final theme = Theme.of(context);
    final cs = theme.colorScheme;
    final hasMultiChildGroup =
        segments.any((s) => s.children.length > 1 || s.preset != null);
    final shouldFoldLoose = !hasMultiChildGroup && segments.length > 2;

    if (shouldFoldLoose && !_looseExpanded) {
      return Container(
        margin: const EdgeInsets.only(top: 8),
        decoration: BoxDecoration(
          color: cs.surfaceContainerHighest.withOpacity(0.45),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: cs.outlineVariant),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: () => setState(() => _looseExpanded = true),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Row(
              children: [
                Icon(Icons.palette_outlined, size: 18, color: cs.primary),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        ui.expandAllArtists
                            .replaceAll('{count}', '${segments.length}'),
                        style: theme.textTheme.labelMedium
                            ?.copyWith(fontWeight: FontWeight.w600),
                      ),
                      Text(
                        segments.take(3).map((s) => s.label).join(', ') +
                            (segments.length > 3 ? '…' : ''),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall
                            ?.copyWith(color: cs.onSurfaceVariant),
                      ),
                    ],
                  ),
                ),
                Icon(Icons.keyboard_arrow_down,
                    size: 18, color: cs.onSurfaceVariant),
              ],
            ),
          ),
        ),
      );
    }

    return Container(
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        color: cs.surfaceContainerHighest.withOpacity(0.35),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: cs.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (shouldFoldLoose)
            Padding(
              padding: const EdgeInsets.fromLTRB(4, 0, 2, 4),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      ui.artistCount
                          .replaceAll('{count}', '${segments.length}'),
                      style: theme.textTheme.labelSmall
                          ?.copyWith(color: cs.onSurfaceVariant),
                    ),
                  ),
                  TextButton.icon(
                    style: TextButton.styleFrom(
                      visualDensity: VisualDensity.compact,
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                    ),
                    onPressed: () => setState(() {
                      _looseExpanded = false;
                      _activeWeightKey = null;
                    }),
                    icon: const Icon(Icons.keyboard_arrow_up, size: 16),
                    label: Text(ui.collapseAllArtists,
                        style: theme.textTheme.labelSmall),
                  ),
                ],
              ),
            ),
          for (var segIndex = 0; segIndex < segments.length; segIndex += 1)
            _buildSegmentCard(context, segments[segIndex], segIndex, ui),
        ],
      ),
    );
  }

  Widget _buildSegmentCard(
    BuildContext context,
    StylePromptSegment segment,
    int segIndex,
    StyleComposerUiCopy ui,
  ) {
    final theme = Theme.of(context);
    final cs = theme.colorScheme;
    final key = segment.preset != null
        ? 'preset:${segment.preset!.id}:$segIndex'
        : 'seg:$segIndex';
    final weightKey = 'seg:$key';
    final selectedForWheel = _activeWeightKey == weightKey;
    final canExpand = segment.children.length > 1;
    final expanded = canExpand && (_expanded[key] ?? false);

    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      decoration: BoxDecoration(
        color: selectedForWheel
            ? cs.primaryContainer.withOpacity(0.38)
            : segment.preset != null
                ? cs.primaryContainer.withOpacity(0.22)
                : cs.surface,
        borderRadius: BorderRadius.circular(9),
        border: Border.all(
          width: selectedForWheel ? 1.5 : 1,
          color: selectedForWheel
              ? cs.primary
              : segment.preset != null
                  ? cs.primary.withOpacity(0.4)
                  : cs.outlineVariant,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _WeightGestureRow(
            active: selectedForWheel,
            tooltip: selectedForWheel ? ui.wheelHint : segment.raw,
            onDelta: (delta) => widget.onChanged(
              adjustStyleSegmentWeight(
                  widget.value, segIndex, delta, widget.presets),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 5),
              child: Row(
                children: [
                  Expanded(
                    child: InkWell(
                      borderRadius: BorderRadius.circular(6),
                      onTap: canExpand
                          ? () => setState(() => _expanded[key] = !expanded)
                          : () => _toggleSelect(weightKey),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 2, vertical: 2),
                        child: Row(
                          children: [
                            _StyleThumb(
                              coverPath: segment.coverPath,
                              isArtistTag: segment.isArtistTag,
                            ),
                            const SizedBox(width: 6),
                            Flexible(
                              child: Text(
                                segment.label,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: theme.textTheme.labelMedium
                                    ?.copyWith(fontWeight: FontWeight.w600),
                              ),
                            ),
                            if (canExpand) ...[
                              const SizedBox(width: 5),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 5, vertical: 1),
                                decoration: BoxDecoration(
                                  color: cs.surfaceContainerHighest,
                                  borderRadius:
                                      BorderRadius.circular(StudioRadii.pill),
                                ),
                                child: Text(
                                  ui.artistCount.replaceAll(
                                      '{count}', '${segment.children.length}'),
                                  style: theme.textTheme.labelSmall?.copyWith(
                                    fontSize: 10,
                                    color: cs.onSurfaceVariant,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 2),
                              Icon(
                                expanded
                                    ? Icons.keyboard_arrow_up
                                    : Icons.keyboard_arrow_down,
                                size: 16,
                                color: cs.onSurfaceVariant,
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  _WeightControls(
                    weight: segment.weight,
                    selected: selectedForWheel,
                    ui: ui,
                    onSelectToggle: () => _toggleSelect(weightKey),
                    onAdjust: (delta) => widget.onChanged(
                      adjustStyleSegmentWeight(
                          widget.value, segIndex, delta, widget.presets),
                    ),
                    onRemove: () {
                      if (_activeWeightKey == weightKey ||
                          (_activeWeightKey?.startsWith('child:$key:') ??
                              false)) {
                        setState(() => _activeWeightKey = null);
                      }
                      widget.onChanged(
                        removeStylePromptSegment(
                            widget.value, segIndex, widget.presets),
                      );
                    },
                    removeTooltip: ui.removeSegment,
                  ),
                ],
              ),
            ),
          ),
          if (expanded)
            Container(
              decoration: BoxDecoration(
                color: cs.surface.withOpacity(0.65),
                border: Border(
                  top: BorderSide(color: cs.outlineVariant.withOpacity(0.6)),
                ),
                borderRadius:
                    const BorderRadius.vertical(bottom: Radius.circular(8)),
              ),
              padding: const EdgeInsets.fromLTRB(10, 4, 6, 6),
              child: Column(
                children: [
                  for (var subIndex = 0;
                      subIndex < segment.children.length;
                      subIndex += 1)
                    _buildSubItemRow(
                        context, key, segment, segIndex, subIndex, ui),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildSubItemRow(
    BuildContext context,
    String parentKey,
    StylePromptSegment segment,
    int segIndex,
    int subIndex,
    StyleComposerUiCopy ui,
  ) {
    final child = segment.children[subIndex];
    final childKey = 'child:$parentKey:$subIndex';
    final selectedForWheel = _activeWeightKey == childKey;
    final effectiveWeight = segment.outerWrapped
        ? ((child.weight ?? 1.0) * (segment.weight ?? 1.0))
        : child.weight;
    final cs = Theme.of(context).colorScheme;

    return _WeightGestureRow(
      active: selectedForWheel,
      tooltip: selectedForWheel ? ui.wheelHint : child.raw,
      onDelta: (delta) => widget.onChanged(
        adjustStyleSubItemWeight(
            widget.value, segIndex, subIndex, delta, widget.presets),
      ),
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 1.5),
        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
        decoration: selectedForWheel
            ? BoxDecoration(
                color: cs.primaryContainer.withOpacity(0.32),
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: cs.primary),
              )
            : null,
        child: Row(
          children: [
            Expanded(
              child: InkWell(
                borderRadius: BorderRadius.circular(4),
                onTap: () => _toggleSelect(childKey),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 2),
                  child: Text(
                    child.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
              ),
            ),
            const SizedBox(width: 4),
            _WeightControls(
              weight: effectiveWeight,
              selected: selectedForWheel,
              ui: ui,
              onSelectToggle: () => _toggleSelect(childKey),
              onAdjust: (delta) => widget.onChanged(
                adjustStyleSubItemWeight(
                    widget.value, segIndex, subIndex, delta, widget.presets),
              ),
              onRemove: () {
                if (_activeWeightKey == childKey) {
                  setState(() => _activeWeightKey = null);
                }
                widget.onChanged(
                  removeStyleSubItem(
                      widget.value, segIndex, subIndex, widget.presets),
                );
              },
              removeTooltip: ui.removeSubItem,
            ),
          ],
        ),
      ),
    );
  }
}

class _StyleThumb extends StatelessWidget {
  final String? coverPath;
  final bool isArtistTag;

  const _StyleThumb({required this.coverPath, required this.isArtistTag});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final path = coverPath;
    final hasPath = path != null && path.isNotEmpty;
    final fallback = Icon(
      isArtistTag ? Icons.palette_outlined : Icons.auto_awesome_outlined,
      size: 14,
      color: cs.primary,
    );
    final thumbPx = (24 * MediaQuery.devicePixelRatioOf(context)).round().clamp(24, 96);
    return Container(
      width: 24,
      height: 24,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: cs.primary.withOpacity(0.12),
        borderRadius: BorderRadius.circular(5),
      ),
      child: hasPath
          ? imageFile(
              File(path),
              width: 24,
              height: 24,
              fit: BoxFit.cover,
              cacheWidth: thumbPx,
              cacheHeight: thumbPx,
              filterQuality: FilterQuality.low,
              gaplessPlayback: true,
              errorBuilder: (_, __, ___) => fallback,
            )
          : fallback,
    );
  }
}

/// Only intercepts wheel/swipe weight adjustments when [active] is true.
/// When inactive, vertical scrolling behaves normally without accidental edits.
class _WeightGestureRow extends StatefulWidget {
  final bool active;
  final String tooltip;
  final ValueChanged<double> onDelta;
  final Widget child;

  const _WeightGestureRow({
    required this.active,
    required this.tooltip,
    required this.onDelta,
    required this.child,
  });

  @override
  State<_WeightGestureRow> createState() => _WeightGestureRowState();
}

class _WeightGestureRowState extends State<_WeightGestureRow> {
  double _dragAccum = 0;

  @override
  Widget build(BuildContext context) {
    if (!widget.active) {
      return Tooltip(
        message: widget.tooltip,
        waitDuration: const Duration(milliseconds: 500),
        child: widget.child,
      );
    }
    return Listener(
      onPointerSignal: (signal) {
        if (signal is PointerScrollEvent && signal.scrollDelta.dy.abs() >= 1) {
          GestureBinding.instance.pointerSignalResolver.register(
            signal,
            (_) {
              final dir = signal.scrollDelta.dy < 0 ? 1.0 : -1.0;
              widget.onDelta(dir * defaultStyleWeightStep);
            },
          );
        }
      },
      child: GestureDetector(
        behavior: HitTestBehavior.translucent,
        onHorizontalDragUpdate: (details) {
          _dragAccum += details.delta.dx;
          while (_dragAccum >= 18) {
            _dragAccum -= 18;
            widget.onDelta(defaultStyleWeightStep);
          }
          while (_dragAccum <= -18) {
            _dragAccum += 18;
            widget.onDelta(-defaultStyleWeightStep);
          }
        },
        onHorizontalDragEnd: (_) => _dragAccum = 0,
        child: Tooltip(
          message: widget.tooltip,
          waitDuration: const Duration(milliseconds: 500),
          child: widget.child,
        ),
      ),
    );
  }
}

class _WeightControls extends StatelessWidget {
  final double? weight;
  final bool selected;
  final StyleComposerUiCopy ui;
  final VoidCallback onSelectToggle;
  final ValueChanged<double> onAdjust;
  final VoidCallback onRemove;
  final String removeTooltip;

  const _WeightControls({
    required this.weight,
    required this.selected,
    required this.ui,
    required this.onSelectToggle,
    required this.onAdjust,
    required this.onRemove,
    required this.removeTooltip,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final active = weight != null && (weight! - 1.0).abs() >= 0.001;
    final label = active ? '${formatStyleWeight(weight!)}×' : '1×';

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Tooltip(
          message: ui.wheelHint,
          child: InkWell(
            borderRadius: BorderRadius.circular(StudioRadii.pill),
            onTap: onSelectToggle,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
              decoration: BoxDecoration(
                color: selected
                    ? cs.primary
                    : active
                        ? cs.primary.withOpacity(0.14)
                        : cs.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(StudioRadii.pill),
              ),
              child: Text(
                label,
                style: Theme.of(context).textTheme.labelSmall?.copyWith(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      color: selected
                          ? cs.onPrimary
                          : active
                              ? cs.primary
                              : cs.onSurfaceVariant,
                    ),
              ),
            ),
          ),
        ),
        _MiniIconBtn(
          icon: Icons.remove,
          tooltip: ui.weightDown,
          onTap: () => onAdjust(-defaultStyleWeightStep),
        ),
        _MiniIconBtn(
          icon: Icons.add,
          tooltip: ui.weightUp,
          onTap: () => onAdjust(defaultStyleWeightStep),
        ),
        _MiniIconBtn(
          icon: Icons.close,
          tooltip: removeTooltip,
          isDanger: true,
          onTap: onRemove,
        ),
      ],
    );
  }
}

class _MiniIconBtn extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;
  final bool isDanger;

  const _MiniIconBtn({
    required this.icon,
    required this.tooltip,
    required this.onTap,
    this.isDanger = false,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Tooltip(
      message: tooltip,
      child: InkWell(
        borderRadius: BorderRadius.circular(6),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(4),
          child: Icon(
            icon,
            size: 15,
            color: isDanger ? cs.error : cs.onSurfaceVariant,
          ),
        ),
      ),
    );
  }
}
