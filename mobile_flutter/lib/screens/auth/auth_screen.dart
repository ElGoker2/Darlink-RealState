import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../core/localization/app_localizations.dart';
import '../../cubits/auth_cubit.dart';
import '../../theme/app_theme.dart';
import '../widgets/common_widgets.dart';

/// Unified authentication screen for Guest users.
/// Deliberately contains ZERO Admin switches, toggles, or buttons.
class AuthScreen extends StatefulWidget {
  const AuthScreen({
    super.key,
    this.initialError,
    this.onSuccessClose,
  });

  final String? initialError;
  final VoidCallback? onSuccessClose;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _nameCtrl = TextEditingController();

  bool _isSignUp = false;
  bool _obscurePassword = true;
  bool _submitting = false;
  String _selectedRole = 'buyer';
  String? _error;
  String? _infoMessage;

  @override
  void initState() {
    super.initState();
    _error = widget.initialError;
  }

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _nameCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;

    setState(() {
      _submitting = true;
      _error = null;
      _infoMessage = null;
    });

    final authCubit = context.read<AuthCubit>();
    if (_isSignUp) {
      final result = await authCubit.signUp(
        email: _emailCtrl.text.trim(),
        password: _passwordCtrl.text,
        fullName: _nameCtrl.text.trim(),
        role: _selectedRole,
      );
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _error = result.error;
        if (result.error == null && result.needsEmailConfirmation) {
          _infoMessage = AppStrings.of(context).tr(
            'تم إنشاء الحساب بنجاح. يرجى تأكيد بريدك الإلكتروني ثم تسجيل الدخول.',
            'Account created. Please confirm your email address, then sign in.',
          );
          _isSignUp = false;
        }
      });
      if (result.error == null && !result.needsEmailConfirmation) {
        widget.onSuccessClose?.call();
      }
    } else {
      final err = await authCubit.signIn(
        email: _emailCtrl.text.trim(),
        password: _passwordCtrl.text,
      );
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _error = err;
      });
      if (err == null) {
        widget.onSuccessClose?.call();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      body: Stack(
        children: [
          Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topRight,
                  end: Alignment.bottomLeft,
                  colors: isDark
                      ? [
                          const Color(0xFF061622),
                          AppTheme.darkBg,
                          const Color(0xFF071B1A),
                        ]
                      : [
                          const Color(0xFFE0F2FE),
                          AppTheme.lightBg,
                          const Color(0xFFDCFCE7),
                        ],
                ),
              ),
            ),
          ),
          SafeArea(
            child: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      if (widget.onSuccessClose != null)
                        IconButton(
                          onPressed: widget.onSuccessClose,
                          icon: const Icon(Icons.close_rounded),
                        )
                      else
                        const SizedBox(width: 48),
                      const QuickPreferenceActions(),
                    ],
                  ),
                ),
                Expanded(
                  child: Center(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 20,
                        vertical: 12,
                      ),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 440),
                        child: ArkanSurfaceCard(
                          padding: const EdgeInsets.all(22),
                          borderRadius: 24,
                          child: Form(
                            key: _formKey,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Center(
                                  child: Column(
                                    children: [
                                      const ArkanBrandMark(size: 56),
                                      const SizedBox(height: 12),
                                      Text(
                                        s.brandFull,
                                        style: const TextStyle(
                                          fontSize: 22,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        _isSignUp
                                            ? s.createAccountTitle
                                            : s.welcomeBack,
                                        style: TextStyle(
                                          fontSize: 13,
                                          color: isDark
                                              ? Colors.white60
                                              : const Color(0xFF64748B),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(height: 20),
                                Container(
                                  padding: const EdgeInsets.all(4),
                                  decoration: BoxDecoration(
                                    color: isDark
                                        ? Colors.white.withValues(alpha: 0.06)
                                        : const Color(0xFFE2E8F0)
                                            .withValues(alpha: 0.7),
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: Row(
                                    children: [
                                      Expanded(
                                        child: _AuthTabButton(
                                          label: s.signIn,
                                          selected: !_isSignUp,
                                          onTap: () => setState(() {
                                            _isSignUp = false;
                                            _error = null;
                                          }),
                                        ),
                                      ),
                                      Expanded(
                                        child: _AuthTabButton(
                                          label: s.signUp,
                                          selected: _isSignUp,
                                          onTap: () => setState(() {
                                            _isSignUp = true;
                                            _error = null;
                                            _infoMessage = null;
                                          }),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(height: 16),
                                if (_error != null)
                                  ErrorBanner(message: _error!),
                                if (_infoMessage != null)
                                  Container(
                                    margin: const EdgeInsets.only(bottom: 12),
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: AppTheme.success
                                          .withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(14),
                                      border: Border.all(
                                        color: AppTheme.success
                                            .withValues(alpha: 0.4),
                                      ),
                                    ),
                                    child: Text(
                                      _infoMessage!,
                                      style: const TextStyle(
                                        color: AppTheme.success,
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                if (_isSignUp) ...[
                                  TextFormField(
                                    controller: _nameCtrl,
                                    textInputAction: TextInputAction.next,
                                    decoration: InputDecoration(
                                      labelText: s.fullName,
                                      prefixIcon: const Icon(
                                        Icons.person_outline_rounded,
                                        size: 20,
                                      ),
                                    ),
                                    validator: (v) {
                                      if (v == null || v.trim().length < 2) {
                                        return s.tr(
                                          'يرجى إدخال الاسم الكامل.',
                                          'Please enter your full name.',
                                        );
                                      }
                                      return null;
                                    },
                                  ),
                                  const SizedBox(height: 12),
                                  Text(
                                    s.tr('نوع الحساب', 'Account type'),
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: _RoleOptionTile(
                                          title: s.tr('مشتري', 'Buyer'),
                                          icon: Icons.search_rounded,
                                          selected: _selectedRole == 'buyer',
                                          onTap: () => setState(
                                            () => _selectedRole = 'buyer',
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: _RoleOptionTile(
                                          title: s.tr('بائع / مالك', 'Seller'),
                                          icon: Icons.home_work_outlined,
                                          selected: _selectedRole == 'seller',
                                          onTap: () => setState(
                                            () => _selectedRole = 'seller',
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 12),
                                ],
                                TextFormField(
                                  controller: _emailCtrl,
                                  keyboardType: TextInputType.emailAddress,
                                  textInputAction: TextInputAction.next,
                                  decoration: InputDecoration(
                                    labelText: s.email,
                                    prefixIcon: const Icon(
                                      Icons.email_outlined,
                                      size: 20,
                                    ),
                                  ),
                                  validator: (v) {
                                    final value = v?.trim() ?? '';
                                    if (!value.contains('@')) {
                                      return s.tr(
                                        'أدخل بريداً إلكترونياً صحيحاً.',
                                        'Enter a valid email address.',
                                      );
                                    }
                                    return null;
                                  },
                                ),
                                const SizedBox(height: 12),
                                TextFormField(
                                  controller: _passwordCtrl,
                                  obscureText: _obscurePassword,
                                  textInputAction: TextInputAction.done,
                                  onFieldSubmitted: (_) => _submit(),
                                  decoration: InputDecoration(
                                    labelText: s.password,
                                    prefixIcon: const Icon(
                                      Icons.lock_outline_rounded,
                                      size: 20,
                                    ),
                                    suffixIcon: IconButton(
                                      onPressed: () => setState(
                                        () => _obscurePassword =
                                            !_obscurePassword,
                                      ),
                                      icon: Icon(
                                        _obscurePassword
                                            ? Icons.visibility_outlined
                                            : Icons.visibility_off_outlined,
                                        size: 20,
                                      ),
                                    ),
                                  ),
                                  validator: (v) {
                                    if ((v?.length ?? 0) < 6) {
                                      return s.tr(
                                        'كلمة المرور يجب أن لا تقل عن 6 أحرف.',
                                        'Password must be at least 6 characters.',
                                      );
                                    }
                                    return null;
                                  },
                                ),
                                const SizedBox(height: 18),
                                ElevatedButton(
                                  onPressed: _submitting ? null : _submit,
                                  child: _submitting
                                      ? const SizedBox(
                                          width: 18,
                                          height: 18,
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2,
                                            color: Colors.white,
                                          ),
                                        )
                                      : Text(_isSignUp ? s.signUp : s.signIn),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _AuthTabButton extends StatelessWidget {
  const _AuthTabButton({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(
          gradient: selected ? AppTheme.brandGradient : null,
          borderRadius: BorderRadius.circular(10),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            color: selected
                ? Colors.white
                : (Theme.of(context).brightness == Brightness.dark
                    ? Colors.white70
                    : const Color(0xFF334155)),
          ),
        ),
      ),
    );
  }
}

class _RoleOptionTile extends StatelessWidget {
  const _RoleOptionTile({
    required this.title,
    required this.icon,
    required this.selected,
    required this.onTap,
  });

  final String title;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
        decoration: BoxDecoration(
          color: selected
              ? AppTheme.teal500.withValues(alpha: 0.14)
              : Colors.transparent,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: selected
                ? AppTheme.teal500
                : Theme.of(context).dividerColor,
            width: selected ? 1.5 : 1,
          ),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              icon,
              size: 16,
              color: selected ? AppTheme.teal500 : null,
            ),
            const SizedBox(width: 6),
            Text(
              title,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: selected ? AppTheme.teal500 : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
