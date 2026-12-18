import 'dart:async';

import 'package:flutter/material.dart';

/// Displays a modal dialog via [DialogRoute] and disposes [disposables] only
/// after `route.completed` resolves, preventing "used after being disposed"
/// exceptions while the dialog's reverse transition animation is still running.
Future<T?> showManagedDialog<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  required Iterable<ChangeNotifier> disposables,
  bool barrierDismissible = true,
  bool useRootNavigator = true,
}) async {
  final list = disposables.toList(growable: false);
  final navigator = Navigator.of(context, rootNavigator: useRootNavigator);
  final route = DialogRoute<T>(
    context: context,
    themes: InheritedTheme.capture(from: context, to: navigator.context),
    barrierDismissible: barrierDismissible,
    barrierColor:
        Theme.of(context).dialogTheme.barrierColor ?? Colors.black54,
    traversalEdgeBehavior: TraversalEdgeBehavior.closedLoop,
    builder: builder,
  );
  final resultFuture = navigator.push(route);
  unawaited(route.completed.whenComplete(() {
    for (final disposable in list) {
      disposable.dispose();
    }
  }));
  return resultFuture;
}
