import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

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

class PromptFindPage extends StatefulWidget {
  final String value, language, seed;
  const PromptFindPage(
      {super.key, required this.value, required this.language, this.seed = ''});
  @override
  State<PromptFindPage> createState() => _PromptFindState();
}

class _PromptFindState extends State<PromptFindPage> {
  late final _query = TextEditingController(text: widget.seed);
  final _scroll = ScrollController();
  final _paragraph = GlobalKey();
  List<RegExpMatch> _matches = [];
  int _i = 0;
  void _find(String q) {
    _matches = q.isEmpty
        ? []
        : RegExp(RegExp.escape(q), caseSensitive: false, unicode: true)
            .allMatches(widget.value)
            .toList();
    _i = 0;
    _reveal();
  }

  @override
  void initState() {
    super.initState();
    _find(widget.seed);
  }

  void _reveal() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _matches.isEmpty || !_scroll.hasClients) return;
      final p = _paragraph.currentContext?.findRenderObject();
      if (p is! RenderParagraph) return;
      final m = _matches[_i];
      final boxes = p.getBoxesForSelection(
          TextSelection(baseOffset: m.start, extentOffset: m.end));
      if (boxes.isEmpty) return;
      final pos = _scroll.position;
      if (boxes.first.top < pos.pixels ||
          boxes.last.bottom > pos.pixels + pos.viewportDimension) {
        _scroll.jumpTo((boxes.first.top - pos.viewportDimension / 3)
            .clamp(0.0, pos.maxScrollExtent)
            .toDouble());
      }
    });
  }

  void _move(int d) {
    if (_matches.isEmpty) return;
    setState(() => _i = (_i + d) % _matches.length);
    _reveal();
  }

  @override
  void dispose() {
    _query.dispose();
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = findPromptLabels(widget.language),
        m = _matches.isEmpty ? null : _matches[_i];
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
        appBar: AppBar(title: Text(t[0]), actions: [
          IconButton(
              tooltip: t[3],
              icon: const Icon(Icons.check),
              onPressed: () => Navigator.pop(
                  context,
                  m == null
                      ? null
                      : TextSelection(
                          baseOffset: m.start, extentOffset: m.end)))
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
                      onChanged: (q) => setState(() => _find(q))),
                  Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                    Expanded(
                        child: Semantics(
                            liveRegion: true,
                            child: Text(_query.text.isEmpty
                                ? ''
                                : m == null
                                    ? t[4]
                                    : '${_i + 1}/${_matches.length}'))),
                    IconButton(
                        tooltip: t[1],
                        onPressed: m == null ? null : () => _move(-1),
                        icon: const Icon(Icons.keyboard_arrow_up)),
                    IconButton(
                        tooltip: t[2],
                        onPressed: m == null ? null : () => _move(1),
                        icon: const Icon(Icons.keyboard_arrow_down)),
                  ]),
                  Expanded(
                      child: SingleChildScrollView(
                          controller: _scroll,
                          child: Align(
                              alignment: Alignment.topLeft,
                              child: RichText(
                                  key: _paragraph,
                                  textScaler: MediaQuery.textScalerOf(context),
                                  text: TextSpan(
                                      style:
                                          Theme.of(context).textTheme.bodyLarge,
                                      children: m == null
                                          ? [TextSpan(text: widget.value)]
                                          : [
                                              TextSpan(
                                                  text: widget.value
                                                      .substring(0, m.start)),
                                              TextSpan(
                                                  text: widget.value.substring(
                                                      m.start, m.end),
                                                  style: TextStyle(
                                                      color: colors
                                                          .onTertiaryContainer,
                                                      backgroundColor: colors
                                                          .tertiaryContainer,
                                                      fontWeight:
                                                          FontWeight.bold)),
                                              TextSpan(
                                                  text: widget.value
                                                      .substring(m.end)),
                                            ]))))),
                ]))));
  }
}
