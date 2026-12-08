import 'dart:convert';
import 'dart:math';

import 'package:flutter/material.dart';

import 'blank_module_api.dart';

class BlankModuleForm extends StatelessWidget {
  const BlankModuleForm({
    super.key,
    required this.businessId,
    required this.sessionId,
    required this.businessName,
    required this.create,
    required this.onCreated,
  });

  final String businessId;
  final String sessionId;
  final String businessName;
  final BlankModuleCreate create;
  final ValueChanged<CreatedModule> onCreated;

  @override
  Widget build(BuildContext context) => _BusinessModuleForm(
    key: ValueKey((sessionId, businessId)),
    businessId: businessId,
    businessName: businessName,
    create: create,
    onCreated: onCreated,
  );
}

class _BusinessModuleForm extends StatefulWidget {
  const _BusinessModuleForm({
    required super.key,
    required this.businessId,
    required this.businessName,
    required this.create,
    required this.onCreated,
  });

  final String businessId;
  final String businessName;
  final BlankModuleCreate create;
  final ValueChanged<CreatedModule> onCreated;

  @override
  State<_BusinessModuleForm> createState() => _BusinessModuleFormState();
}

class _FieldInput {
  final label = TextEditingController();
  FieldKind kind = FieldKind.shortText;
}

class _BusinessModuleFormState extends State<_BusinessModuleForm> {
  final _form = GlobalKey<FormState>();
  final _label = TextEditingController();
  final _recordType = TextEditingController();
  final _fields = <_FieldInput>[];
  String? _requestKey;
  BlankModuleDraft? _pendingDraft;
  bool _saving = false;
  bool _saved = false;
  String? _status;

  @override
  void dispose() {
    _label.dispose();
    _recordType.dispose();
    for (final field in _fields) {
      field.label.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (_saving || _saved) return;
    if (_pendingDraft == null) {
      if (!_form.currentState!.validate()) return;
      _pendingDraft = BlankModuleDraft(
        _label.text.trim(),
        _recordType.text.trim(),
        [
          for (final item in _fields)
            DraftField(item.label.text.trim(), item.kind),
        ],
      );
      final random = Random.secure();
      _requestKey = base64UrlEncode(
        List.generate(24, (_) => random.nextInt(256)),
      );
    }
    setState(() {
      _saving = true;
      _status = null;
    });
    try {
      final result = await widget.create(
        widget.businessId,
        _pendingDraft!,
        _requestKey!,
      );
      if (!mounted) return;
      setState(() {
        _saved = true;
        _pendingDraft = null;
        _status = 'Module draft saved.';
      });
      widget.onCreated(result);
    } on BlankModuleRejection catch (error) {
      if (!mounted) return;
      setState(() {
        if (error.status != 401 && error.status != 403 && error.status != 409) {
          _pendingDraft = null;
        }
        _status = switch (error.status) {
          401 => 'Sign in again to retry this draft.',
          403 =>
            'You do not have permission to create a module for this Business.',
          409 =>
            'This request could not be reconciled. Refresh your Business workspace before trying again.',
          _ => 'Check the draft fields and try again.',
        };
      });
    } on Exception {
      if (!mounted) return;
      setState(
        () =>
            _status = 'Save could not be confirmed. Retry to check this draft.',
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String? _validateLabel(String? value) {
    final label = value?.trim() ?? '';
    if (label.isEmpty) return 'Enter a name.';
    if (label.length > 120 || RegExp(r'[\x00-\x1f\x7f]').hasMatch(label)) {
      return 'Use up to 120 characters without control characters.';
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final editable = !_saved && !_saving && _pendingDraft == null;
    return Form(
      key: _form,
      child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(
            widget.businessName,
            style: Theme.of(context).textTheme.labelLarge,
          ),
          Text(
            'Create module draft',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          TextFormField(
            controller: _label,
            enabled: editable,
            decoration: const InputDecoration(labelText: 'Module name'),
            validator: _validateLabel,
          ),
          TextFormField(
            controller: _recordType,
            enabled: editable,
            decoration: const InputDecoration(labelText: 'Record type name'),
            validator: _validateLabel,
          ),
          for (final (index, field) in _fields.indexed)
            Column(
              key: ObjectKey(field),
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextFormField(
                  controller: field.label,
                  enabled: editable,
                  decoration: InputDecoration(
                    labelText: 'Field ${index + 1} name',
                  ),
                  validator: _validateLabel,
                ),
                DropdownButtonFormField<FieldKind>(
                  initialValue: field.kind,
                  decoration: InputDecoration(
                    labelText: 'Field ${index + 1} type',
                  ),
                  items: [
                    for (final kind in FieldKind.values)
                      DropdownMenuItem(value: kind, child: Text(kind.label)),
                  ],
                  onChanged: editable
                      ? (kind) => setState(() => field.kind = kind!)
                      : null,
                ),
                TextButton(
                  onPressed: editable
                      ? () => setState(() {
                          _fields.removeAt(index);
                          WidgetsBinding.instance.addPostFrameCallback(
                            (_) => field.label.dispose(),
                          );
                        })
                      : null,
                  child: Text('Remove field ${index + 1}'),
                ),
              ],
            ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              onPressed: editable && _fields.length < 32
                  ? () => setState(() => _fields.add(_FieldInput()))
                  : null,
              child: const Text('Add field'),
            ),
          ),
          if (_status case final status?)
            Semantics(liveRegion: true, child: Text(status)),
          FilledButton(
            onPressed: _saving || _saved ? null : _save,
            child: Text(
              _saving
                  ? 'Saving…'
                  : _pendingDraft == null
                  ? 'Save draft'
                  : 'Retry save',
            ),
          ),
        ],
      ),
    );
  }
}
