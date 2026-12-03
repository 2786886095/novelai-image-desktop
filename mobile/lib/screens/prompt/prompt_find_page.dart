import 'package:flutter/material.dart';

const _labels = {
  'zh-CN': ['在当前提示词中查找', '上一处', '下一处', '返回编辑', '没有匹配项'],
  'zh-TW': ['在目前提示詞中尋找', '上一處', '下一處', '返回編輯', '沒有符合項目'],
  'en-US': [
    'Find in current prompt',
    'Previous match',
    'Next match',
    'Return to editor',
    'No matches'
  ],
  'ja-JP': ['現在のプロンプト内を検索', '前の一致', '次の一致', '編集に戻る', '一致なし'],
  'ko-KR': ['현재 프롬프트에서 찾기', '이전 일치', '다음 일치', '편집으로 돌아가기', '일치 없음'],
};
List<String> findPromptLabels(String language) =>
    _labels[language] ?? _labels['en-US']!;

// Paint the active hit without replacing EditableText or moving the IME caret.
class _HighlightController extends TextEditingController {
  TextRange? hit;
  @override
  TextSpan buildTextSpan(
      {required BuildContext context,
      TextStyle? style,
      required bool withComposing}) {
    final h = hit;
    if (h == null ||
        h.end > text.length ||
        (withComposing &&
            value.isComposingRangeValid &&
            !value.composing.isCollapsed)) {
      return super.buildTextSpan(
          context: context, style: style, withComposing: withComposing);
    }
    final colors = Theme.of(context).colorScheme;
    return TextSpan(style: style, children: [
      TextSpan(text: text.substring(0, h.start)),
      TextSpan(
          text: h.textInside(text),
          style: TextStyle(
              backgroundColor: colors.tertiaryContainer,
              color: colors.onTertiaryContainer)),
      TextSpan(text: text.substring(h.end)),
    ]);
  }

  void highlight(TextRange? next) {
    if (next != hit) {
      hit = next;
      notifyListeners();
    }
  }
}

class PromptFindPage extends StatefulWidget {
  final String language, seed;
  final TextEditingController owner;
  final ValueChanged<String> onChanged;
  final ValueChanged<TextSelection> onSelection;
  const PromptFindPage(
      {super.key,
      required this.owner,
      required this.onSelection,
      required this.language,
      required this.onChanged,
      this.seed = ''});
  @override
  State<PromptFindPage> createState() => _PromptFindState();
}

class _PromptFindState extends State<PromptFindPage> {
  late final _query = TextEditingController(text: widget.seed);
  late final _body = _HighlightController()..value = widget.owner.value;
  final _field = GlobalKey();
  List<RegExpMatch> _matches = [];
  int _i = 0;
  void _refresh({bool navigate = false, TextSelection? initial}) {
    final q = _query.text;
    _matches = q.isEmpty
        ? []
        : RegExp(RegExp.escape(q), caseSensitive: false, unicode: true)
            .allMatches(_body.text)
            .toList();
    if (initial != null) {
      _i = _matches
          .indexWhere((m) => m.start == initial.start && m.end == initial.end);
    }
    _i = _matches.isEmpty ? 0 : _i.clamp(0, _matches.length - 1);
    _highlight(navigate);
  }

  void _highlight(bool navigate) {
    final m = _matches.isEmpty ? null : _matches[_i];
    final hit = m == null
        ? null
        : TextSelection(baseOffset: m.start, extentOffset: m.end);
    _body.highlight(hit);
    if (navigate && hit != null) {
      _body.selection = hit;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || _body.selection != hit) return;
        void reveal(Element e) {
          if (e is StatefulElement && e.state is EditableTextState) {
            (e.state as EditableTextState).bringIntoView(hit.extent);
          } else {
            e.visitChildren(reveal);
          }
        }

        _field.currentContext?.visitChildElements(reveal);
      });
    }
  }

  void _rememberCaret() => widget.onSelection(_body.selection);

  void _externalChange() {
    if (widget.owner.text == _body.text) return;
    _body.value = widget.owner.value;
    setState(() => _refresh());
  }

  @override
  void initState() {
    super.initState();
    _body.addListener(_rememberCaret);
    widget.owner.addListener(_externalChange);
    _refresh(navigate: true, initial: widget.owner.selection);
  }

  @override
  void dispose() {
    widget.owner.removeListener(_externalChange);
    _body.dispose();
    _query.dispose();
    super.dispose();
  }

  void _move(int delta) {
    if (_matches.isEmpty) return;
    setState(() {
      _i = (_i + delta) % _matches.length;
      _highlight(true);
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = findPromptLabels(widget.language);
    return Scaffold(
        appBar: AppBar(title: Text(t[0]), actions: [
          IconButton(
              tooltip: t[3],
              icon: const Icon(Icons.check),
              onPressed: () => Navigator.pop(context, _body.selection)),
        ]),
        body: SafeArea(
            child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(children: [
                  TextField(
                      controller: _query,
                      autofocus: true,
                      decoration: InputDecoration(
                          prefixIcon: const Icon(Icons.search),
                          labelText: t[0]),
                      textInputAction: TextInputAction.next,
                      onEditingComplete: () => _move(1),
                      onChanged: (_) => setState(() {
                            _i = 0;
                            _refresh(navigate: true);
                          })),
                  Row(children: [
                    Expanded(
                        child: Semantics(
                            liveRegion: true,
                            child: Text(_query.text.isEmpty
                                ? ''
                                : _matches.isEmpty
                                    ? t[4]
                                    : '${_i + 1}/${_matches.length}'))),
                    IconButton(
                        tooltip: t[1],
                        onPressed: _matches.length < 2 ? null : () => _move(-1),
                        icon: const Icon(Icons.keyboard_arrow_up)),
                    IconButton(
                        tooltip: t[2],
                        onPressed: _matches.length < 2 ? null : () => _move(1),
                        icon: const Icon(Icons.keyboard_arrow_down))
                  ]),
                  Expanded(
                      child: TextField(
                          key: _field,
                          controller: _body,
                          expands: true,
                          minLines: null,
                          maxLines: null,
                          textAlignVertical: TextAlignVertical.top,
                          onChanged: (v) {
                            widget.owner.value = _body.value;
                            widget.onChanged(v);
                            setState(() => _refresh());
                          }))
                ]))));
  }
}
