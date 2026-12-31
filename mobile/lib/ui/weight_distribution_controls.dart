import 'package:flutter/material.dart';

import '../artist/weight_distribution.dart';
import 'studio_theme.dart';

class _DeferredNumberField extends StatefulWidget {
  final double value;
  final double min;
  final double max;
  final ValueChanged<double> onCommit;

  const _DeferredNumberField({
    required this.value,
    required this.min,
    required this.max,
    required this.onCommit,
  });

  @override
  State<_DeferredNumberField> createState() => _DeferredNumberFieldState();
}

class _DeferredNumberFieldState extends State<_DeferredNumberField> {
  late final TextEditingController _controller;
  late final FocusNode _focusNode;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.value.toStringAsFixed(1));
    _focusNode = FocusNode()..addListener(_handleFocus);
  }

  @override
  void didUpdateWidget(covariant _DeferredNumberField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_focusNode.hasFocus && widget.value != oldWidget.value) {
      _controller.text = widget.value.toStringAsFixed(1);
    }
  }

  void _handleFocus() {
    if (!_focusNode.hasFocus) _commit();
  }

  void _commit() {
    final parsed = double.tryParse(_controller.text.trim());
    final next =
        (parsed ?? widget.value).clamp(widget.min, widget.max).toDouble();
    final rounded = (next * 10).round() / 10;
    _controller.text = rounded.toStringAsFixed(1);
    widget.onCommit(rounded);
  }

  @override
  void dispose() {
    _focusNode
      ..removeListener(_handleFocus)
      ..dispose();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => TextFormField(
        controller: _controller,
        focusNode: _focusNode,
        style: const TextStyle(fontFeatures: StudioTheme.tabularFigures),
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: const InputDecoration(
          isDense: true,
          border: OutlineInputBorder(),
        ),
        onFieldSubmitted: (_) => _focusNode.unfocus(),
        onTapOutside: (_) => _focusNode.unfocus(),
      );
}

class WeightDistributionControls extends StatelessWidget {
  final WeightControlMode mode;
  final double lower;
  final double upper;
  final WeightDistributionConfig config;
  final ValueChanged<WeightControlMode> onModeChanged;
  final ValueChanged<WeightDistributionConfig> onChanged;

  const WeightDistributionControls({
    super.key,
    required this.mode,
    required this.lower,
    required this.upper,
    required this.config,
    required this.onModeChanged,
    required this.onChanged,
  });

  Widget _label(BuildContext context, String title, String help) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(title),
          const SizedBox(width: 4),
          Tooltip(
            message: help,
            triggerMode: TooltipTriggerMode.tap,
            child: Icon(Icons.help_outline,
                size: 17,
                color: Theme.of(context).colorScheme.onSurfaceVariant),
          ),
        ],
      );

  Widget _control(
    BuildContext context, {
    required String title,
    required String help,
    required double value,
    required double min,
    required double max,
    required ValueChanged<double> onChanged,
  }) {
    final safe = value.clamp(min, max).toDouble();
    return LayoutBuilder(builder: (context, constraints) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: _label(context, title, help)),
              SizedBox(
                width: 82,
                child: _DeferredNumberField(
                  value: safe,
                  min: min,
                  max: max,
                  onCommit: onChanged,
                ),
              ),
            ],
          ),
          Slider(
            value: safe,
            min: min,
            max: max,
            divisions: ((max - min) * 10).round().clamp(1, 100),
            onChanged: onChanged,
          ),
        ],
      );
    });
  }

  Widget _preview(BuildContext context, WeightDistributionConfig normalized) {
    final bins = buildWeightDistributionPreview(lower, upper, normalized);
    final scheme = Theme.of(context).colorScheme;
    final chipStyle = Theme.of(context).textTheme.labelSmall?.copyWith(
          color: scheme.onSurfaceVariant,
          fontFeatures: StudioTheme.tabularFigures,
        );
    Widget summaryChip(String label, String value) => Container(
          padding: const EdgeInsets.symmetric(
            horizontal: StudioSpacing.sm,
            vertical: StudioSpacing.xs,
          ),
          decoration: BoxDecoration(
            color: scheme.surfaceContainer,
            borderRadius: BorderRadius.circular(StudioRadii.pill),
          ),
          child: Text('$label $value', style: chipStyle),
        );
    return Semantics(
      label: '权重概率预览，柱越高表示附近权重越容易出现',
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.fromLTRB(
          StudioSpacing.lg,
          StudioSpacing.md,
          StudioSpacing.lg,
          StudioSpacing.sm,
        ),
        decoration: BoxDecoration(
          color: scheme.surfaceContainerLowest,
          border: Border.all(color: scheme.outlineVariant.withOpacity(0.55)),
          borderRadius: BorderRadius.circular(StudioRadii.panel),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: StudioSpacing.sm,
              runSpacing: StudioSpacing.xs,
              crossAxisAlignment: WrapCrossAlignment.center,
              alignment: WrapAlignment.spaceBetween,
              children: [
                _label(context, '权重概率预览', '按当前参数精确计算，不使用随机模拟。柱越高，附近权重越容易出现。'),
                Wrap(
                  spacing: StudioSpacing.xs,
                  children: [
                    summaryChip('峰值', normalized.mode.toStringAsFixed(1)),
                    summaryChip(
                      '平衡',
                      '${(normalized.softBalance * 100).round()}%',
                    ),
                  ],
                ),
              ],
            ),
            const SizedBox(height: StudioSpacing.sm),
            SizedBox(
              height: 152,
              child: CustomPaint(
                painter: _WeightDistributionPreviewPainter(
                  bins: bins,
                  lower: lower,
                  upper: upper,
                  mode: normalized.mode,
                  color: scheme.primary,
                  surfaceColor: scheme.surfaceContainerLowest,
                  axisColor: scheme.outlineVariant,
                  labelColor: scheme.onSurfaceVariant,
                ),
                size: Size.infinite,
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final normalized = normalizeWeightDistribution(config, lower, upper);
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('权重控制', style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: SegmentedButton<WeightControlMode>(
                segments: const [
                  ButtonSegment(
                      value: WeightControlMode.novice, label: Text('新手版')),
                  ButtonSegment(
                      value: WeightControlMode.advanced, label: Text('进阶版')),
                ],
                selected: {mode},
                onSelectionChanged: (value) => onModeChanged(value.first),
              ),
            ),
            if (mode == WeightControlMode.advanced) ...[
              const SizedBox(height: 12),
              _control(
                context,
                title: '众数',
                help: '权重最集中、最常出现的位置。',
                value: normalized.mode,
                min: lower,
                max: upper,
                onChanged: (value) => onChanged(WeightDistributionConfig(
                  mode: value,
                  leftDispersion: normalized.leftDispersion,
                  rightDispersion: normalized.rightDispersion,
                  softBalance: normalized.softBalance,
                )),
              ),
              _control(
                context,
                title: '左侧离散',
                help: '控制众数左侧权重的分散程度；0 更集中，1 更分散。',
                value: normalized.leftDispersion,
                min: 0,
                max: 1,
                onChanged: (value) => onChanged(WeightDistributionConfig(
                  mode: normalized.mode,
                  leftDispersion: value,
                  rightDispersion: normalized.rightDispersion,
                  softBalance: normalized.softBalance,
                )),
              ),
              _control(
                context,
                title: '右侧离散',
                help: '控制众数右侧权重的分散程度；0 更集中，1 更分散。',
                value: normalized.rightDispersion,
                min: 0,
                max: 1,
                onChanged: (value) => onChanged(WeightDistributionConfig(
                  mode: normalized.mode,
                  leftDispersion: normalized.leftDispersion,
                  rightDispersion: value,
                  softBalance: normalized.softBalance,
                )),
              ),
              _control(
                context,
                title: '软平衡强度',
                help: '整串同向平移，使平均权重靠近众数。0 不修正，1 尽量对齐；触及上下界时除外。',
                value: normalized.softBalance,
                min: 0,
                max: 1,
                onChanged: (value) => onChanged(WeightDistributionConfig(
                  mode: normalized.mode,
                  leftDispersion: normalized.leftDispersion,
                  rightDispersion: normalized.rightDispersion,
                  softBalance: value,
                )),
              ),
              const SizedBox(height: 4),
              _preview(context, normalized),
            ],
          ],
        ),
      ),
    );
  }
}

class _WeightDistributionPreviewPainter extends CustomPainter {
  final List<double> bins;
  final double lower;
  final double upper;
  final double mode;
  final Color color;
  final Color surfaceColor;
  final Color axisColor;
  final Color labelColor;

  const _WeightDistributionPreviewPainter({
    required this.bins,
    required this.lower,
    required this.upper,
    required this.mode,
    required this.color,
    required this.surfaceColor,
    required this.axisColor,
    required this.labelColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    const chartLeft = 42.0;
    const chartRightPadding = 8.0;
    const chartTop = 8.0;
    const chartBottomPadding = 34.0;
    final chartRight = size.width - chartRightPadding;
    final chartBottom = size.height - chartBottomPadding;
    final chartWidth = chartRight - chartLeft;
    final chartHeight = chartBottom - chartTop;
    final highest =
        bins.fold<double>(0, (value, item) => item > value ? item : value);
    final barWidth = chartWidth / bins.length;
    final barPaint = Paint()..color = color.withOpacity(0.20);
    _drawAxes(canvas, chartLeft, chartRight, chartTop, chartBottom);
    final curvePoints = <Offset>[];
    for (var index = 0; index < bins.length; index++) {
      final height = highest <= 0
          ? 1.0
          : (bins[index] / highest * chartHeight).clamp(1.0, chartHeight);
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(chartLeft + index * barWidth + 1.5,
              chartBottom - height, (barWidth - 3).clamp(1, barWidth), height),
          const Radius.circular(2),
        ),
        barPaint,
      );
      curvePoints.add(Offset(
        chartLeft + (index + .5) * barWidth,
        chartBottom - (highest <= 0 ? 0 : bins[index] / highest * chartHeight),
      ));
    }
    _drawCurve(canvas, curvePoints, chartTop, chartBottom);
    final span = upper - lower;
    final modeRatio = span <= 0 ? 0.5 : ((mode - lower) / span).clamp(0.0, 1.0);
    final modeX = chartLeft + modeRatio * chartWidth;
    final modePaint = Paint()
      ..color = color.withOpacity(0.85)
      ..strokeWidth = 1.5;
    for (var y = chartTop; y < chartBottom + 2; y += 6) {
      canvas.drawLine(
        Offset(modeX, y),
        Offset(modeX, (y + 3).clamp(chartTop, chartBottom + 2)),
        modePaint,
      );
    }
    if (curvePoints.isNotEmpty) {
      final peakIndex =
          (modeRatio * (curvePoints.length - 1)).round().clamp(0, curvePoints.length - 1);
      final peakCenter = Offset(modeX, curvePoints[peakIndex].dy);
      canvas.drawCircle(peakCenter, 3.5, Paint()..color = surfaceColor);
      canvas.drawCircle(
        peakCenter,
        3.5,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2,
      );
    }

    final style = TextStyle(
      color: labelColor,
      fontSize: 10,
      fontWeight: FontWeight.w500,
      fontFeatures: StudioTheme.tabularFigures,
    );
    final modeLabelStyle = style.copyWith(
      color: color,
      fontWeight: FontWeight.w700,
    );
    void label(String text, double x, TextAlign align, {bool highlight = false}) {
      final painter = TextPainter(
          text: TextSpan(text: text, style: highlight ? modeLabelStyle : style),
          textDirection: TextDirection.ltr,
          textAlign: align)
        ..layout();
      final dx = align == TextAlign.left
          ? x
          : align == TextAlign.right
              ? x - painter.width
              : x - painter.width / 2;
      painter.paint(canvas,
          Offset(dx.clamp(0, size.width - painter.width), chartBottom + 6));
    }

    label(lower.toStringAsFixed(1), chartLeft, TextAlign.left);
    label(mode.toStringAsFixed(1), modeX, TextAlign.center, highlight: true);
    label(upper.toStringAsFixed(1), chartRight, TextAlign.right);

    final axisTitle = TextPainter(
      text: TextSpan(
        text: '权重',
        style: TextStyle(
          color: labelColor,
          fontSize: 10,
          fontWeight: FontWeight.w600,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    axisTitle.paint(
        canvas,
        Offset(
            chartLeft + (chartWidth - axisTitle.width) / 2, size.height - 12));
  }

  void _drawAxes(
      Canvas canvas, double left, double right, double top, double bottom) {
    final gridPaint = Paint()
      ..color = axisColor.withOpacity(0.45)
      ..strokeWidth = 1;
    final axisPaint = Paint()
      ..color = labelColor.withOpacity(0.55)
      ..strokeWidth = 1;
    final style = TextStyle(
      color: labelColor,
      fontSize: 9,
      fontFeatures: StudioTheme.tabularFigures,
    );
    for (final ratio in const [0.0, .25, .5, .75, 1.0]) {
      final y = bottom - ratio * (bottom - top);
      canvas.drawLine(Offset(left, y), Offset(right, y), gridPaint);
      final label = TextPainter(
        text: TextSpan(text: ratio.toStringAsFixed(2), style: style),
        textDirection: TextDirection.ltr,
      )..layout();
      label.paint(canvas, Offset(left - label.width - 6, y - label.height / 2));
    }
    canvas.drawLine(Offset(left, bottom), Offset(right, bottom), axisPaint);
  }

  void _drawCurve(
      Canvas canvas, List<Offset> points, double top, double bottom) {
    if (points.isEmpty) return;
    final path = Path()..moveTo(points.first.dx, points.first.dy);
    for (var index = 1; index < points.length; index++) {
      final previous = points[index - 1];
      final current = points[index];
      final middleX = (previous.dx + current.dx) / 2;
      path.cubicTo(
          middleX, previous.dy, middleX, current.dy, current.dx, current.dy);
    }
    if (points.length > 1) {
      final areaPath = Path.from(path)
        ..lineTo(points.last.dx, bottom)
        ..lineTo(points.first.dx, bottom)
        ..close();
      final areaPaint = Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [color.withOpacity(0.22), color.withOpacity(0.02)],
        ).createShader(
          Rect.fromLTRB(points.first.dx, top, points.last.dx, bottom),
        );
      canvas.drawPath(areaPath, areaPaint);
    }
    canvas.drawPath(
      path,
      Paint()
        ..color = color
        ..strokeWidth = 2.0
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..style = PaintingStyle.stroke,
    );
  }

  @override
  bool shouldRepaint(covariant _WeightDistributionPreviewPainter oldDelegate) =>
      oldDelegate.bins != bins ||
      oldDelegate.lower != lower ||
      oldDelegate.upper != upper ||
      oldDelegate.mode != mode ||
      oldDelegate.color != color ||
      oldDelegate.surfaceColor != surfaceColor ||
      oldDelegate.axisColor != axisColor;
}
