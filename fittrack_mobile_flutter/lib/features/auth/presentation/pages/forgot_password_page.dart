import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/providers/app_providers.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../core/widgets/app_widgets.dart';

class ForgotPasswordPage extends ConsumerStatefulWidget {
  const ForgotPasswordPage({super.key});

  @override
  ConsumerState<ForgotPasswordPage> createState() => _ForgotPasswordPageState();
}

class _ForgotPasswordPageState extends ConsumerState<ForgotPasswordPage> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  final _confirmation = TextEditingController();
  bool _codeSent = false;
  bool _busy = false;
  bool _obscurePassword = true;
  bool _obscureConfirmation = true;

  @override
  void dispose() {
    _email.dispose();
    _code.dispose();
    _password.dispose();
    _confirmation.dispose();
    super.dispose();
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _sendCode() async {
    if (!_codeSent && !(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    final result = await ref
        .read(authProvider.notifier)
        .requestPasswordReset(_email.text.trim());
    if (!mounted) return;
    setState(() => _busy = false);
    if (result.isSuccess) {
      setState(() {
        _codeSent = true;
        _code.clear();
      });
      _showMessage('Le code a été envoyé. Il est valable pendant 10 minutes.');
    } else {
      _showMessage(result.failure!.message);
    }
  }

  Future<void> _updatePassword() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    final result = await ref.read(authProvider.notifier).resetPassword(
          email: _email.text.trim(),
          code: _code.text.trim(),
          newPassword: _password.text,
        );
    if (!mounted) return;
    setState(() => _busy = false);
    if (result.isSuccess) {
      final messenger = ScaffoldMessenger.of(context);
      context.go('/login');
      messenger.showSnackBar(
        const SnackBar(content: Text('Mot de passe mis à jour. Tu peux te connecter.')),
      );
    } else {
      _showMessage(result.failure!.message);
    }
  }

  void _changeEmail() {
    setState(() {
      _codeSent = false;
      _code.clear();
      _password.clear();
      _confirmation.clear();
    });
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          leading: IconButton(
            onPressed: () => context.go('/login'),
            icon: const Icon(Icons.arrow_back),
            tooltip: 'Retour à la connexion',
          ),
          title: const Text('Mot de passe oublié'),
        ),
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(AppSpacing.screen),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Form(
                  key: _formKey,
                  child: AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(Icons.lock_reset,
                            color: AppColors.primary, size: 32),
                        const SizedBox(height: 12),
                        Text(
                          _codeSent ? 'Vérifie ta boîte mail' : 'Réinitialise ton mot de passe',
                          style: const TextStyle(
                            color: AppColors.text,
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          _codeSent
                              ? 'Saisis le code à 6 chiffres reçu, puis choisis un nouveau mot de passe.'
                              : 'Saisis l’adresse e-mail associée à ton compte FitTrack.',
                          style: const TextStyle(
                            color: AppColors.textMuted,
                            fontSize: 13,
                          ),
                        ),
                        const SizedBox(height: 20),
                        TextFormField(
                          controller: _email,
                          readOnly: _codeSent,
                          keyboardType: TextInputType.emailAddress,
                          textInputAction: _codeSent ? TextInputAction.next : TextInputAction.done,
                          decoration: const InputDecoration(
                            labelText: 'Adresse e-mail',
                            prefixIcon: Icon(Icons.alternate_email),
                          ),
                          validator: (value) {
                            final email = value?.trim() ?? '';
                            return RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email)
                                ? null
                                : 'Adresse e-mail invalide';
                          },
                        ),
                        if (_codeSent) ...[
                          const SizedBox(height: 12),
                          Align(
                            alignment: Alignment.centerRight,
                            child: TextButton(
                              onPressed: _busy ? null : _changeEmail,
                              child: const Text('Changer d’adresse e-mail'),
                            ),
                          ),
                          TextFormField(
                            controller: _code,
                            keyboardType: TextInputType.number,
                            textInputAction: TextInputAction.next,
                            maxLength: 6,
                            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                            decoration: const InputDecoration(
                              labelText: 'Code reçu par e-mail',
                              prefixIcon: Icon(Icons.pin_outlined),
                              counterText: '',
                            ),
                            validator: (value) =>
                                RegExp(r'^\d{6}$').hasMatch(value?.trim() ?? '')
                                    ? null
                                    : 'Saisis les 6 chiffres du code',
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _password,
                            obscureText: _obscurePassword,
                            textInputAction: TextInputAction.next,
                            decoration: InputDecoration(
                              labelText: 'Nouveau mot de passe',
                              prefixIcon: const Icon(Icons.lock_outline),
                              suffixIcon: IconButton(
                                onPressed: () => setState(
                                  () => _obscurePassword = !_obscurePassword,
                                ),
                                icon: Icon(_obscurePassword
                                    ? Icons.visibility_off_outlined
                                    : Icons.visibility_outlined),
                              ),
                            ),
                            validator: (value) => value != null && value.length >= 8
                                ? null
                                : '8 caractères minimum',
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _confirmation,
                            obscureText: _obscureConfirmation,
                            textInputAction: TextInputAction.done,
                            decoration: InputDecoration(
                              labelText: 'Confirmer le nouveau mot de passe',
                              prefixIcon: const Icon(Icons.lock_reset),
                              suffixIcon: IconButton(
                                onPressed: () => setState(
                                  () => _obscureConfirmation = !_obscureConfirmation,
                                ),
                                icon: Icon(_obscureConfirmation
                                    ? Icons.visibility_off_outlined
                                    : Icons.visibility_outlined),
                              ),
                            ),
                            validator: (value) => value == _password.text
                                ? null
                                : 'Les mots de passe ne correspondent pas',
                          ),
                        ],
                        const SizedBox(height: 20),
                        AppButton(
                          label: _busy
                              ? 'Patiente…'
                              : _codeSent
                                  ? 'Mettre à jour le mot de passe'
                                  : 'Envoyer le code',
                          icon: _codeSent ? Icons.check : Icons.email_outlined,
                          onPressed: _busy
                              ? null
                              : _codeSent
                                  ? _updatePassword
                                  : _sendCode,
                        ),
                        if (_codeSent) ...[
                          const SizedBox(height: 8),
                          Center(
                            child: TextButton(
                              onPressed: _busy ? null : _sendCode,
                              child: const Text('Renvoyer un code'),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
}
