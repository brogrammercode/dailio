import 'dart:async';

import 'package:flutter/material.dart';

import 'blank_module_api.dart';
import 'operator_session.dart';
import 'operator_shell.dart' show confirmLeavingDraft;

typedef WorkspaceRead = Future<Map<String, Object?>> Function(String path);

class OperatorWorkspace extends StatefulWidget {
  const OperatorWorkspace({
    super.key,
    required this.context,
    required this.read,
    required this.command,
    this.onDraftChanged,
  });
  final OperatorContext context;
  final WorkspaceRead read;
  final ModuleCommand command;
  final ValueChanged<bool>? onDraftChanged;

  @override
  State<OperatorWorkspace> createState() => _OperatorWorkspaceState();
}

class _OperatorWorkspaceState extends State<OperatorWorkspace> {
  bool _loading = true;
  bool _sending = false;
  String? _notice;
  ({String type, String? id})? _editor;
  ({Map item, String decision})? _confirmation;
  Map<String, Object?>? _projection;
  ({String id, String command, Map<String, Object?> body, String key})?
  _pending;
  String get _root =>
      '/v1/operator/businesses/${widget.context.business.id}/workspace';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final projection = await widget.read(_root);
      if (!mounted) return;
      setState(() => _projection = projection);
    } on OperatorResponse catch (error) {
      if (!mounted) return;
      setState(() => _projection = null);
      _notice = error.status == 403 ? 'forbidden' : 'failed';
    } on Exception {
      if (!mounted) return;
      setState(() {
        _projection = null;
        _notice = 'failed';
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _action(Map item, [String? decision]) async {
    if (_sending || _pending != null) return;
    if (item case {
      'commandId': final String command,
      'id': final String id,
      'expectedVersion': final int version,
    }) {
      final schema = switch (item['inputSchema']) {
        final Map schema => schema,
        null when command == 'workflow.task.vote@1' => {
          'decision': ['approve', 'reject'],
        },
        null
            when command == 'workflow.task.claim@1' ||
                command == 'workflow.task.complete@1' =>
          const {},
        _ => null,
      };
      if (schema == null) return;
      final decisions = schema['decision'];
      if (decision == null
          ? schema.isNotEmpty
          : decisions is! List || !decisions.contains(decision)) {
        return;
      }
      _pending = (
        id: id,
        command: command,
        body: {
          'resourceId': id,
          'expectedVersion': version,
          'input': {if (decision != null) 'decision': decision},
        },
        key: newModuleRequestKey(),
      );
      await _send();
    }
  }

  Future<void> _send() async {
    final pending = _pending;
    if (pending == null || _sending) return;
    setState(() {
      _sending = true;
      _notice = null;
    });
    try {
      await widget.command(
        widget.context.business.id,
        pending.command,
        pending.body,
        pending.key,
      );
      if (!mounted) return;
      _pending = null;
      _notice = 'confirmed';
      await _load();
    } on OperatorResponse catch (error) {
      if (!mounted) return;
      if (error.status != 401) _pending = null;
      _notice = error.status == 403
          ? 'forbidden'
          : error.status == 409 || error.status == 412
          ? 'changed'
          : 'failed';
      if (_pending == null) await _load();
    } on Exception {
      if (!mounted) return;
      _notice = 'unknown';
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _draft(String type, [String? id]) {
    if (_pending != null || _sending) return;
    setState(() => _editor = (type: type, id: id));
  }

  void _confirm(Map item, String decision) =>
      setState(() => _confirmation = (item: item, decision: decision));

  void _closeDraft() {
    widget.onDraftChanged?.call(false);
    setState(() => _editor = null);
    _load();
  }

  Widget _section(String name, List<Widget> Function(List items) display) {
    final part = _projection?[name];
    final items = part is Map && part['state'] == 'ready'
        ? part['items']
        : null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          _label(context, name),
          style: Theme.of(context).textTheme.titleMedium,
        ),
        if (items is! List)
          Text(_label(context, 'unavailable'))
        else if (items.isEmpty)
          Text(_label(context, 'empty'))
        else
          ...display(items),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_editor case final editor?)
      return _DraftEditor(
        businessId: widget.context.business.id,
        typeId: editor.type,
        draftId: editor.id,
        read: widget.read,
        command: widget.command,
        onClose: _closeDraft,
        onChanged: widget.onDraftChanged,
      );
    if (_confirmation case final confirmation?)
      return Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_label(context, 'confirm')),
            TextButton(
              onPressed: () => setState(() => _confirmation = null),
              child: Text(_label(context, 'cancel')),
            ),
            FilledButton(
              onPressed: () {
                setState(() => _confirmation = null);
                _action(confirmation.item, confirmation.decision);
              },
              child: Text(_label(context, confirmation.decision)),
            ),
          ],
        ),
      );
    if (_loading && _projection == null)
      return const Center(child: CircularProgressIndicator());
    final canAct = !_loading && !_sending && _pending == null;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                _label(context, 'workspace'),
                style: Theme.of(context).textTheme.headlineSmall,
              ),
            ),
            IconButton(
              onPressed: canAct ? _load : null,
              icon: const Icon(Icons.refresh),
              tooltip: _label(context, 'refresh'),
            ),
          ],
        ),
        if (_notice case final notice?)
          Semantics(liveRegion: true, child: Text(_label(context, notice))),
        if (_sending) const LinearProgressIndicator(),
        if (_pending != null && !_sending)
          FilledButton(onPressed: _send, child: Text(_label(context, 'retry'))),
        if (_projection == null)
          FilledButton(
            onPressed: _loading ? null : _load,
            child: Text(_label(context, 'refresh')),
          )
        else ...[
          _section(
            'inbox',
            (items) => [
              for (final item in items.whereType<Map>())
                ListTile(
                  title: Text(
                    _label(
                      context,
                      item['action'] == 'vote' ? 'approval-task' : 'work-task',
                    ),
                  ),
                  subtitle: Text(
                    item['dueAt'] is String
                        ? (item['dueAt'] as String).split('T').first
                        : '',
                  ),
                  trailing: item['action'] == 'vote'
                      ? Wrap(
                          children: [
                            TextButton(
                              onPressed: canAct
                                  ? () => _confirm(item, 'approve')
                                  : null,
                              child: Text(_label(context, 'approve')),
                            ),
                            TextButton(
                              onPressed: canAct
                                  ? () => _confirm(item, 'reject')
                                  : null,
                              child: Text(_label(context, 'reject')),
                            ),
                          ],
                        )
                      : TextButton(
                          onPressed: canAct ? () => _action(item) : null,
                          child: Text(
                            _label(
                              context,
                              item['action'] == 'complete'
                                  ? 'complete'
                                  : 'claim',
                            ),
                          ),
                        ),
                ),
            ],
          ),
          _section(
            'drafts',
            (items) => [
              for (final item in items.whereType<Map>())
                if (item case {
                  'id': final String id,
                  'typeId': final String type,
                  'label': final String label,
                })
                  ListTile(
                    title: Text(label),
                    onTap: canAct ? () => _draft(type, id) : null,
                    trailing: const Icon(Icons.edit_outlined),
                  ),
            ],
          ),
          _section(
            'types',
            (items) => [
              for (final item in items.whereType<Map>())
                if (item case {
                  'id': final String type,
                  'label': final String label,
                })
                  ListTile(
                    title: Text(label),
                    onTap: canAct ? () => _draft(type) : null,
                    trailing: const Icon(Icons.add_circle_outline),
                  ),
            ],
          ),
        ],
      ],
    );
  }
}

class _DraftEditor extends StatefulWidget {
  const _DraftEditor({
    required this.businessId,
    required this.typeId,
    required this.draftId,
    required this.read,
    required this.command,
    required this.onClose,
    required this.onChanged,
  });
  final String businessId;
  final String typeId;
  final String? draftId;
  final VoidCallback onClose;
  final ValueChanged<bool>? onChanged;
  final WorkspaceRead read;
  final ModuleCommand command;

  @override
  State<_DraftEditor> createState() => _DraftEditorState();
}

class _DraftEditorState extends State<_DraftEditor> {
  final _text = <String, TextEditingController>{};
  final _values = <String, Object>{};
  final _cleared = <String>{};
  List<Map> _fields = [];
  bool _loading = true, _saving = false, _changed = false;
  String? _notice, _id;
  int? _schemaVersion, _version;
  Timer? _debounce;
  ({Map<String, Object?> body, String key})? _pending;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    for (final field in _text.values) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final id = widget.draftId;
      final result = await widget.read(
        '/v1/operator/businesses/${widget.businessId}/workspace/record-types/${widget.typeId}'
        '${id == null ? '' : '?draft=$id'}',
      );
      if (!mounted) return;
      if (result case {
        'version': final int version,
        'fields': final List fields,
        'values': final Map values,
      }) {
        _schemaVersion = version;
        _fields = fields.whereType<Map>().toList();
        if (result['draft'] case {
          'id': final String draftId,
          'version': final int version,
        }) {
          _id = draftId;
          _version = version;
        }
        for (final field in _fields) {
          final id = field['id'] as String;
          final value = values[id];
          if (value is Object) _values[id] = value;
          if (field['kind'] != 'boolean') {
            final text = value is Map
                ? value['minorUnits']?.toString()
                : value?.toString();
            _text[id] = TextEditingController(text: text ?? '');
          }
        }
      } else {
        _notice = 'failed';
      }
    } on OperatorResponse catch (error) {
      _notice = error.status == 403
          ? 'forbidden'
          : error.status == 412
          ? 'changed'
          : 'failed';
    } on Exception {
      _notice = 'failed';
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _edit(String id, Object? value) {
    if (value == null) {
      _values.remove(id);
      if (_id != null) _cleared.add(id);
    } else {
      _values[id] = value;
      _cleared.remove(id);
    }
    setState(() => _changed = true);
    widget.onChanged?.call(true);
    _debounce?.cancel();
    _debounce = Timer(const Duration(seconds: 1), _save);
  }

  Future<void> _save() async {
    if (_saving ||
        !mounted ||
        _schemaVersion == null ||
        (!_changed && _pending == null))
      return;
    final pending = _pending ??= (
      body: {
        'resourceId': widget.typeId,
        'expectedVersion': _schemaVersion,
        'input': {
          'values': Map<String, Object>.of(_values),
          if (_cleared.isNotEmpty) 'clearedFields': _cleared.toList(),
          if (_id != null) ...{'draftId': _id, 'draftVersion': _version},
        },
      },
      key: newModuleRequestKey(),
    );
    setState(() {
      _saving = true;
      _notice = null;
    });
    try {
      final result = await widget.command(
        widget.businessId,
        'custom-record.draft.save@1',
        pending.body,
        pending.key,
      );
      if (!mounted) return;
      if (result case {'id': final String id, 'version': final int version}) {
        _id = id;
        _version = version;
        _pending = null;
        _cleared.clear();
        _changed = false;
        widget.onChanged?.call(false);
        _notice = 'draft-saved';
      } else {
        _notice = 'unknown';
      }
    } on OperatorResponse catch (error) {
      if (!mounted) return;
      if (error.status != 401) _pending = null;
      _notice = error.status == 403
          ? 'forbidden'
          : error.status == 412
          ? 'changed'
          : 'failed';
    } on Exception {
      _notice = 'unknown';
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _leave() async {
    if (_saving) return;
    _debounce?.cancel();
    if (_changed && !await confirmLeavingDraft(context)) return;
    if (mounted) widget.onClose();
  }

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(16),
    children: [
      Text(
        _label(context, 'edit-draft'),
        style: Theme.of(context).textTheme.titleLarge,
      ),

      if (_loading || _saving) const LinearProgressIndicator(),
      if (_notice case final notice?)
        Semantics(liveRegion: true, child: Text(_label(context, notice))),
      for (final field in _fields)
        if (field case {
          'id': final String id,
          'label': final String label,
          'kind': final String kind,
        })
          if (kind == 'boolean')
            CheckboxListTile(
              title: Text(label),
              value: _values[id] == true,
              onChanged: _saving || _pending != null
                  ? null
                  : (value) => _edit(id, value),
            )
          else
            TextField(
              controller: _text[id],
              enabled: !_saving && _pending == null,
              decoration: InputDecoration(
                labelText: label,
                helperText: kind == 'money' ? 'INR / paise' : null,
              ),
              onChanged: (raw) {
                final value = raw.trim();
                _edit(
                  id,
                  value.isEmpty
                      ? null
                      : kind == 'money'
                      ? {'currency': 'INR', 'minorUnits': value}
                      : value,
                );
              },
            ),

      Wrap(
        children: [
          TextButton(
            onPressed: _saving ? null : _leave,
            child: Text(_label(context, 'close')),
          ),
          FilledButton(
            onPressed: !_saving && (_pending != null || _changed)
                ? _save
                : null,
            child: Text(
              _label(context, _pending == null ? 'save-draft' : 'retry'),
            ),
          ),
        ],
      ),
    ],
  );
}

String _label(BuildContext context, String key) {
  const words = <String, (String, String)>{
    'workspace': ('Workspace', 'कार्यस्थल'),
    'inbox': ('Inbox', 'इनबॉक्स'),
    'drafts': ('Private drafts', 'निजी ड्राफ़्ट'),
    'types': ('New record draft', 'नया रिकॉर्ड ड्राफ़्ट'),
    'refresh': ('Refresh', 'ताज़ा करें'),
    'retry': ('Retry', 'फिर कोशिश करें'),
    'empty': ('Nothing here yet.', 'अभी यहाँ कुछ नहीं है।'),
    'unavailable': ('Temporarily unavailable.', 'अभी उपलब्ध नहीं है।'),
    'forbidden': ('Access is unavailable.', 'पहुँच उपलब्ध नहीं है।'),
    'failed': (
      'The request could not be completed.',
      'अनुरोध पूरा नहीं हो सका।',
    ),
    'changed': (
      'The item changed. Review the latest version.',
      'आइटम बदल गया। नया संस्करण देखें।',
    ),
    'unknown': (
      'Outcome unknown. Retry the same request.',
      'परिणाम अज्ञात है। वही अनुरोध दोहराएँ।',
    ),
    'confirmed': ('Action confirmed.', 'कार्रवाई की पुष्टि हुई।'),
    'confirm': ('Confirm approval decision', 'अनुमोदन की पुष्टि करें'),
    'cancel': ('Cancel', 'रद्द करें'),
    'approval-task': ('Approval task', 'अनुमोदन कार्य'),
    'work-task': ('Work task', 'कार्य'),
    'approve': ('Approve', 'अनुमोदित करें'),
    'reject': ('Reject', 'अस्वीकार करें'),
    'claim': ('Claim', 'कार्य लें'),
    'complete': ('Complete', 'पूरा करें'),
    'edit-draft': ('Private record draft', 'निजी रिकॉर्ड ड्राफ़्ट'),
    'draft-saved': ('Draft saved.', 'ड्राफ़्ट सहेजा गया।'),
    'close': ('Close', 'बंद करें'),
    'save-draft': ('Save draft', 'ड्राफ़्ट सहेजें'),
  };
  final entry = words[key]!;
  return Localizations.localeOf(context).languageCode == 'hi'
      ? entry.$2
      : entry.$1;
}
