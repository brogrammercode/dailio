import 'package:flutter/material.dart';

import 'blank_module_api.dart';
import 'blank_module_form.dart';
import 'record_uploads.dart';

class BlankModuleJourney extends StatelessWidget {
  const BlankModuleJourney({
    super.key,
    required this.businessId,
    required this.sessionId,
    required this.businessName,
    required this.create,
    required this.command,
    this.uploads,
    this.onDraftChanged,
    this.pickAttachments = pickRecordAttachments,
  });

  final String businessId;
  final String sessionId;
  final String businessName;
  final BlankModuleCreate create;
  final ModuleCommand command;
  final RecordUploads? uploads;
  final ValueChanged<bool>? onDraftChanged;
  final Future<List<LocalAttachment>> Function() pickAttachments;

  @override
  Widget build(BuildContext context) => _BusinessJourney(
    key: ValueKey((sessionId, businessId)),
    businessId: businessId,
    sessionId: sessionId,
    businessName: businessName,
    create: create,
    command: command,
    uploads: uploads,
    onDraftChanged: onDraftChanged,
    pickAttachments: pickAttachments,
  );
}

class _BusinessJourney extends StatefulWidget {
  const _BusinessJourney({
    required super.key,
    required this.businessId,
    required this.sessionId,
    required this.businessName,
    required this.create,
    required this.command,
    required this.uploads,
    required this.onDraftChanged,
    required this.pickAttachments,
  });

  final String businessId;
  final String sessionId;
  final String businessName;
  final BlankModuleCreate create;
  final ModuleCommand command;
  final RecordUploads? uploads;
  final ValueChanged<bool>? onDraftChanged;
  final Future<List<LocalAttachment>> Function() pickAttachments;

  @override
  State<_BusinessJourney> createState() => _BusinessJourneyState();
}

enum _ModuleStep { draft, previewed, published, active }

class _PendingCommand {
  _PendingCommand(this.command, this.body, this.apply, this.onCommitted)
    : key = newModuleRequestKey();

  final String command;
  final Map<String, Object?> body;
  final String key;
  bool uncertain = false;
  final String Function(Map<String, Object?>) apply;
  final void Function(Map<String, Object?>)? onCommitted;
}

class _BusinessJourneyState extends State<_BusinessJourney> {
  CreatedModule? _module;
  var _step = _ModuleStep.draft;
  final _values = <String, Object>{};
  final _text = <String, TextEditingController>{};
  final _records = <String>[];
  String? _relatedField;
  String? _relatedRecord;
  _PendingCommand? _pending;
  bool _saving = false;
  String? _status;
  List<LocalAttachment> _files = [];

  @override
  void dispose() {
    for (final input in _text.values) {
      input.dispose();
    }
    super.dispose();
  }

  void _open(CreatedModule module) {
    setState(() {
      _module = module;
      for (final field in module.fields) {
        if (field.kind != FieldKind.boolean)
          _text[field.id] = TextEditingController();
      }
    });
  }

  Map<String, Object?> _envelope(
    Map<String, Object?> input, {
    String? subject,
  }) => {
    'resourceId': subject ?? _module!.id,
    'expectedVersion': _module!.version,
    'input': input,
  };

  void _start(
    String command,
    Map<String, Object?> body,
    String Function(Map<String, Object?>) apply, {
    void Function(Map<String, Object?>)? onCommitted,
  }) {
    if (_pending != null || _saving) return;
    _pending = _PendingCommand(command, body, apply, onCommitted);
    _send();
  }

  Future<void> _send() async {
    final pending = _pending;
    if (pending == null || _saving) return;
    setState(() {
      _saving = true;
      _status = null;
    });
    try {
      final result = await widget.command(
        widget.businessId,
        pending.command,
        pending.body,
        pending.key,
      );
      pending.onCommitted?.call(result);
      if (!mounted) return;
      setState(() {
        _status = pending.apply(result);
        _pending = null;
      });
    } on BlankModuleRejection catch (error) {
      if (!mounted) return;
      setState(() {
        if (error.status != 401 &&
            !(pending.uncertain && error.status == 403) &&
            error.code != 'IDEMPOTENCY_CONFLICT')
          _pending = null;
        _status = switch (error.status) {
          401 => 'Sign in again to retry this action.',
          403 => 'You do not have permission for this action in this Business.',
          412 =>
            'The configuration changed. Reopen the module before continuing.',
          _ when error.code == 'PUBLICATION_BLOCKED' =>
            'Publication is waiting for affected work to finish.',
          _ =>
            'The server rejected the action. Review the values or prerequisites and retry.',
        };
      });
      if (_pending == null && _files.isNotEmpty)
        widget.onDraftChanged?.call(true);
    } on Exception {
      pending.uncertain = true;
      if (!mounted) return;
      setState(
        () => _status = 'The outcome is unknown. Retry the same request.',
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _addRelationship() => _start(
    'configuration.relationship.add@1',
    _envelope({
      'sourceTypeId': _module!.recordTypeId,
      'targetTypeId': _module!.recordTypeId,
      'label': 'Related record',
      'cardinality': 'many-to-many',
    }),
    (result) {
      final field = result['fieldId'];
      final version = result['version'];
      if (field is! String || version is! int)
        throw const FormatException('Invalid relationship.');
      _relatedField = field;
      _module = CreatedModule(
        _module!.id,
        _module!.recordTypeId,
        version,
        fields: _module!.fields,
      );
      return 'Related record field added.';
    },
  );

  void _preview() => _start(
    'configuration.preview.run@1',
    _envelope({
      'synthetic': true,
      'recordTypeId': _module!.recordTypeId,
      'label': 'Guided preview',
      'persona': 'editor',
      'expected': 'accepted',
      'simulatedAt':
          DateTime.now().toUtc().toIso8601String().split('.').first + 'Z',
      'values': Map<String, Object>.of(_values),
    }),
    (result) {
      if (result['passed'] != true)
        return 'The preview needs valid sample values.';
      _step = _ModuleStep.previewed;
      for (final input in _text.values) {
        input.clear();
      }
      _values.clear();
      return 'Synthetic preview passed.';
    },
  );

  void _publish() =>
      _start('configuration.module.publish@1', _envelope({}), (result) {
        if (result['publishedVersion'] != _module!.version)
          throw const FormatException('Invalid publication.');
        _step = _ModuleStep.published;
        return 'Module published.';
      });

  void _activate() => _start('configuration.module.activate@1', _envelope({}), (
    result,
  ) {
    if (result['state'] == 'pending') {
      final checks = result['checks'];
      final missing = checks is Map
          ? [
              if (checks['entitlement'] == false) 'capability access',
              if (checks['dependency'] == false) 'required modules',
              if (checks['provider'] == false) 'provider setup',
            ]
          : <String>[];
      return 'Activation pending${missing.isEmpty ? '.' : ' — ${missing.join(', ')}.'}';
    }
    if (result['state'] != 'active')
      throw const FormatException('Invalid activation.');
    _step = _ModuleStep.active;
    return 'Module active.';
  });

  Future<void> _pickFiles() async {
    try {
      final result = await widget.pickAttachments();
      if (!mounted || result.isEmpty) return;
      if (result.map((file) => file.digest).toSet().length != result.length)
        throw const FormatException('Duplicate file');
      setState(() {
        _files = result;
        _status = null;
      });
      widget.onDraftChanged?.call(true);
    } on Exception {
      if (mounted) setState(() => _status = mediaLabel(context, 'invalid'));
    }
  }

  void _saveRecord() {
    final files = List<LocalAttachment>.of(_files);
    final uploads = widget.uploads;
    final session = widget.sessionId;
    final business = widget.businessId;
    widget.onDraftChanged?.call(false);
    _start(
      'custom-record.create@1',
      _envelope({
        'values': {
          ..._values,
          if (_relatedField != null && _relatedRecord != null)
            _relatedField!: [_relatedRecord!],
        },
        if (files.isNotEmpty)
          'attachments': files.map((file) => file.declaration).toList(),
      }, subject: _module!.recordTypeId),
      (result) {
        final id = result['id'];
        if (id is! String) throw const FormatException('Invalid record.');
        _records.add(id);
        _files = [];
        _relatedRecord = null;
        for (final input in _text.values) {
          input.clear();
        }
        _values.clear();
        return 'Record ${_records.length} saved.';
      },
      onCommitted: files.isEmpty
          ? null
          : (result) {
              if (result case {
                'id': final String record,
                'attachments': final List items,
              }) {
                final ids = items
                    .whereType<Map>()
                    .map((item) => item['id'])
                    .whereType<String>()
                    .toList();
                uploads?.begin(session, business, record, ids, files);
              } else {
                throw const FormatException('Invalid attachment receipt');
              }
            },
    );
  }

  Widget _input(CreatedField field, bool editable) {
    if (field.kind == FieldKind.boolean)
      return CheckboxListTile(
        title: Text(field.label),
        value: _values[field.id] == true,
        onChanged: editable
            ? (value) => setState(() => _values[field.id] = value!)
            : null,
      );
    return TextField(
      controller: _text[field.id],
      enabled: editable,
      decoration: InputDecoration(
        labelText: field.label,
        helperText: switch (field.kind) {
          FieldKind.money => 'Amount in paise',
          FieldKind.date => 'YYYY-MM-DD',
          FieldKind.time => 'HH:MM',
          _ => null,
        },
      ),
      onChanged: (text) {
        final value = text.trim();
        if (value.isEmpty) {
          _values.remove(field.id);
        } else {
          _values[field.id] = field.kind == FieldKind.money
              ? {'currency': 'INR', 'minorUnits': value}
              : value;
        }
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final module = _module;
    if (module == null)
      return BlankModuleForm(
        businessId: widget.businessId,
        sessionId: widget.sessionId,
        businessName: widget.businessName,
        create: widget.create,
        onCreated: _open,
      );
    final ready = !_saving && _pending == null;
    final title = switch (_step) {
      _ModuleStep.draft => 'Preview module',
      _ModuleStep.previewed => 'Publish module',
      _ModuleStep.published => 'Activate module',
      _ModuleStep.active => 'Create records',
    };
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Text(
          widget.businessName,
          style: Theme.of(context).textTheme.labelLarge,
        ),
        Text(title, style: Theme.of(context).textTheme.headlineSmall),
        if (_step == _ModuleStep.draft) ...[
          const Text('Use sample values for this preview.'),
          if (_relatedField == null)
            TextButton(
              onPressed: ready ? _addRelationship : null,
              child: const Text('Add related record field'),
            ),
        ],
        if (_step == _ModuleStep.draft || _step == _ModuleStep.active)
          for (final field in module.fields) _input(field, ready),
        if (_step == _ModuleStep.active && _relatedField != null)
          DropdownButtonFormField<String>(
            key: ValueKey(_records.length),
            initialValue: _relatedRecord,
            decoration: const InputDecoration(labelText: 'Related record'),
            items: [
              for (final (index, id) in _records.indexed)
                DropdownMenuItem(value: id, child: Text('Record ${index + 1}')),
            ],
            onChanged: ready && _records.isNotEmpty
                ? (id) => setState(() => _relatedRecord = id)
                : null,
          ),
        if (_status case final status?)
          Semantics(liveRegion: true, child: Text(status)),
        if (_step == _ModuleStep.active && widget.uploads != null) ...[
          TextButton(
            onPressed: ready ? _pickFiles : null,
            child: Text(mediaLabel(context, 'pick')),
          ),
          for (final file in _files) Text(file.name),
          ScopedUploadPanel(
            uploads: widget.uploads!,
            session: widget.sessionId,
            business: widget.businessId,
          ),
        ],
        FilledButton(
          onPressed: _saving
              ? null
              : _pending != null
              ? _send
              : switch (_step) {
                  _ModuleStep.draft => _preview,
                  _ModuleStep.previewed => _publish,
                  _ModuleStep.published => _activate,
                  _ModuleStep.active => _saveRecord,
                },
          child: Text(
            _saving
                ? 'Working…'
                : _pending != null
                ? 'Retry action'
                : switch (_step) {
                    _ModuleStep.draft => 'Run preview',
                    _ModuleStep.previewed => 'Publish',
                    _ModuleStep.published => 'Check readiness',
                    _ModuleStep.active => 'Save record',
                  },
          ),
        ),
      ],
    );
  }
}
