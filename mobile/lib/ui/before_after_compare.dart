import '../images/coordinated_file_image.dart';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../i18n/runtime_text.dart';
import '../state/app_state.dart';

class _LeftFractionClipper extends CustomClipper<Rect> {
  final double fraction;

  const _LeftFractionClipper(this.fraction);

  @override
  Rect getClip(Size size) => Rect.fromLTWH(
        0,
        0,
        size.width * fraction.clamp(0.0, 1.0),
        size.height,
      );

  @override
  bool shouldReclip(covariant _LeftFractionClipper oldClipper) =>
      oldClipper.fraction != fraction;
}

class BeforeAfterCompare extends StatefulWidget {
  final String beforePath;
  final String afterPath;

  const BeforeAfterCompare({
    super.key,
    required this.beforePath,
    required this.afterPath,
  });

  @override
  State<BeforeAfterCompare> createState() => _BeforeAfterCompareState();
}

class _BeforeAfterCompareState extends State<BeforeAfterCompare> {
  double position = 0.5;

  @override
  void didUpdateWidget(covariant BeforeAfterCompare oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.beforePath != widget.beforePath ||
        oldWidget.afterPath != widget.afterPath) {
      position = 0.5;
    }
  }

  void _move(double dx, double width) {
    if (width <= 0) return;
    setState(() => position = (dx / width).clamp(0.0, 1.0));
  }

  @override
  Widget build(BuildContext context) {
    final language = context.watch<AppState>().settings.language;
    String t(String key) => runtimeTextFor(language, key);
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [Text(t('ui.beforeImage')), Text(t('ui.afterImage'))],
        ),
        const SizedBox(height: 6),
        Expanded(
          child: LayoutBuilder(
            builder: (context, constraints) {
              final width = constraints.maxWidth;
              final height = constraints.maxHeight;
              final lineLeft = (width * position - 1)
                  .clamp(0.0, math.max(0.0, width - 2))
                  .toDouble();
              final handleLeft = (width * position - 16)
                  .clamp(0.0, math.max(0.0, width - 32))
                  .toDouble();
              return GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTapDown: (details) =>
                    _move(details.localPosition.dx, width),
                onHorizontalDragUpdate: (details) =>
                    _move(details.localPosition.dx, width),
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    imageFile(File(widget.afterPath), fit: BoxFit.contain),
                    ClipRect(
                      key: const ValueKey('before-after-clip'),
                      clipper: _LeftFractionClipper(position),
                      child: imageFile(
                        File(widget.beforePath),
                        fit: BoxFit.contain,
                      ),
                    ),
                    Positioned(
                      left: lineLeft,
                      top: 0,
                      bottom: 0,
                      child: Container(width: 2, color: Colors.white),
                    ),
                    Positioned(
                      left: handleLeft,
                      top: math.max(0.0, height / 2 - 16),
                      child: const CircleAvatar(
                        radius: 16,
                        child: Icon(Icons.compare_arrows, size: 18),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}
