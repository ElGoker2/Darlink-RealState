import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/utils/error_formatter.dart';
import '../../core/utils/formatters.dart';
import '../../cubits/auth_cubit.dart';
import '../../models/models.dart';
import '../../services/arkan_repository.dart';
import '../../theme/app_theme.dart';
import '../widgets/common_widgets.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({
    super.key,
    required this.currentUser,
  });

  final ProfileModel currentUser;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _nationalIdCtrl = TextEditingController();
  final _picker = ImagePicker();

  bool _loading = true;
  bool _saving = false;
  bool _uploadingAvatar = false;
  String? _error;
  String? _success;
  List<PropertyModel> _myProperties = [];

  @override
  void initState() {
    super.initState();
    _nameCtrl.text = widget.currentUser.fullName;
    _loadData();
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _nationalIdCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = context.read<ArkanRepository>();
      final details = await repo.fetchMyPrivateDetails();
      final props = widget.currentUser.isAdmin
          ? <PropertyModel>[]
          : await repo.fetchMyProperties();
      if (!mounted) return;
      _phoneCtrl.text = details?.phone ?? '';
      _nationalIdCtrl.text = details?.nationalId ?? '';
      setState(() {
        _myProperties = props;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = formatSupabaseError(e);
      });
    }
  }

  Future<void> _saveDetails() async {
    final s = AppStrings.of(context);
    setState(() {
      _saving = true;
      _error = null;
      _success = null;
    });
    try {
      final repo = context.read<ArkanRepository>();
      await repo.saveMyPrivateDetails(
        nationalId: _nationalIdCtrl.text,
        phone: _phoneCtrl.text,
        fullName: _nameCtrl.text,
      );
      if (!mounted) return;
      context.read<AuthCubit>().updateProfileLocally(
            fullName: _nameCtrl.text.trim(),
          );
      setState(() {
        _saving = false;
        _success = s.tr(
          'تم حفظ بيانات حسابك بنجاح.',
          'Your account details have been saved.',
        );
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = formatSupabaseError(e);
      });
    }
  }

  Future<void> _pickAvatar() async {
    try {
      final picked = await _picker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
        maxWidth: 800,
      );
      if (picked == null) return;
      final lower = picked.path.toLowerCase();
      final mime = lower.endsWith('.png')
          ? 'image/png'
          : (lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
      setState(() {
        _uploadingAvatar = true;
        _error = null;
      });
      if (!mounted) return;
      final repo = context.read<ArkanRepository>();
      final url = await repo.uploadAvatar(File(picked.path), mime);
      if (!mounted) return;
      context.read<AuthCubit>().updateProfileLocally(avatarUrl: url);
      setState(() => _uploadingAvatar = false);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _uploadingAvatar = false;
        _error = formatSupabaseError(e);
      });
    }
  }

  Future<void> _switchRole(UserRole next) async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final repo = context.read<ArkanRepository>();
      await repo.updateAccountRole(next);
      if (!mounted) return;
      context.read<AuthCubit>().updateProfileLocally(role: next);
      setState(() => _saving = false);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = formatSupabaseError(e);
      });
    }
  }

  Color _propStatusColor(PropertyStatus status) {
    switch (status) {
      case PropertyStatus.approved:
        return AppTheme.success;
      case PropertyStatus.rejected:
        return AppTheme.danger;
      case PropertyStatus.pendingReview:
        return AppTheme.warning;
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final user = widget.currentUser;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          s.navProfile,
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
        ),
        actions: [
          const QuickPreferenceActions(),
          IconButton(
            tooltip: s.signOut,
            onPressed: () => context.read<AuthCubit>().signOut(),
            icon: const Icon(Icons.logout_rounded, color: AppTheme.danger),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _loadData,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            ArkanSurfaceCard(
              child: Row(
                children: [
                  Stack(
                    children: [
                      CircleAvatar(
                        radius: 32,
                        backgroundColor:
                            AppTheme.teal500.withValues(alpha: 0.16),
                        backgroundImage:
                            user.avatarUrl != null && user.avatarUrl!.isNotEmpty
                                ? CachedNetworkImageProvider(user.avatarUrl!)
                                : null,
                        child: user.avatarUrl == null || user.avatarUrl!.isEmpty
                            ? Text(
                                AppFormatters.initials(user.fullName),
                                style: const TextStyle(
                                  color: AppTheme.teal500,
                                  fontSize: 20,
                                  fontWeight: FontWeight.w800,
                                ),
                              )
                            : null,
                      ),
                      PositionedDirectional(
                        bottom: 0,
                        end: 0,
                        child: InkWell(
                          onTap: _uploadingAvatar ? null : _pickAvatar,
                          child: Container(
                            padding: const EdgeInsets.all(5),
                            decoration: const BoxDecoration(
                              color: AppTheme.teal600,
                              shape: BoxShape.circle,
                            ),
                            child: _uploadingAvatar
                                ? const SizedBox(
                                    width: 12,
                                    height: 12,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.white,
                                    ),
                                  )
                                : const Icon(
                                    Icons.camera_alt_outlined,
                                    size: 13,
                                    color: Colors.white,
                                  ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          user.fullName,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 6),
                        StatusPill(
                          label: EnumMappers.roleLabel(
                            user.role,
                            isArabic: s.isArabic,
                          ),
                          color: user.isAdmin
                              ? const Color(0xFF0EA5E9)
                              : AppTheme.teal500,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            if (_error != null) ErrorBanner(message: _error!, onRetry: _loadData),
            if (_success != null)
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppTheme.success.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: AppTheme.success.withValues(alpha: 0.4),
                  ),
                ),
                child: Text(
                  _success!,
                  style: const TextStyle(
                    color: AppTheme.success,
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            if (!user.isAdmin && user.role != UserRole.broker) ...[
              ArkanSurfaceCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.tr('نوع استخدام الحساب', 'Account Mode'),
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: ChoiceChip(
                            label: Text(s.buyerRole),
                            selected: user.role == UserRole.buyer,
                            onSelected: _saving
                                ? null
                                : (_) => _switchRole(UserRole.buyer),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: ChoiceChip(
                            label: Text(s.sellerRole),
                            selected: user.role == UserRole.seller,
                            onSelected: _saving
                                ? null
                                : (_) => _switchRole(UserRole.seller),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
            ],
            ArkanSurfaceCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    s.tr(
                      'البيانات الشخصية والتوثيق (خاصة وآمنة)',
                      'Personal & Verification Details (Private)',
                    ),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (_loading)
                    const Center(
                      child: Padding(
                        padding: EdgeInsets.all(16),
                        child: CircularProgressIndicator(),
                      ),
                    )
                  else ...[
                    TextField(
                      controller: _nameCtrl,
                      decoration: InputDecoration(
                        labelText: s.fullName,
                        prefixIcon: const Icon(Icons.person_outline_rounded),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _phoneCtrl,
                      keyboardType: TextInputType.phone,
                      decoration: InputDecoration(
                        labelText: s.tr('رقم الهاتف', 'Phone Number'),
                        prefixIcon: const Icon(Icons.phone_outlined),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _nationalIdCtrl,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: s.tr('الرقم القومي', 'National ID'),
                        prefixIcon: const Icon(Icons.badge_outlined),
                      ),
                    ),
                    const SizedBox(height: 14),
                    ElevatedButton.icon(
                      onPressed: _saving ? null : _saveDetails,
                      icon: _saving
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(Icons.save_outlined, size: 18),
                      label: Text(s.save),
                    ),
                  ],
                ],
              ),
            ),
            if (!user.isAdmin) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () => showSupportTicketSheet(context),
                icon: const Icon(Icons.support_agent_rounded, size: 18),
                label: Text(
                  s.tr('التواصل مع الدعم الفني', 'Contact Support'),
                ),
              ),
              const SizedBox(height: 16),
              Text(
                s.tr(
                  'عقاراتي المضافة (${_myProperties.length})',
                  'My Listings (${_myProperties.length})',
                ),
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 10),
              if (_myProperties.isEmpty)
                ArkanSurfaceCard(
                  child: Text(
                    s.tr(
                      'لم تقم بإضافة أي عقارات بعد.',
                      'You have not listed any properties yet.',
                    ),
                    style: TextStyle(
                      fontSize: 13,
                      color: isDark ? Colors.white60 : const Color(0xFF64748B),
                    ),
                  ),
                )
              else
                ..._myProperties.map(
                  (prop) => ArkanSurfaceCard(
                    margin: const EdgeInsets.only(bottom: 10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                prop.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            StatusPill(
                              label: EnumMappers.propertyStatusLabel(
                                prop.status,
                                isArabic: s.isArabic,
                              ),
                              color: _propStatusColor(prop.status),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          '${prop.city} • ${AppFormatters.formatPrice(prop.price, isArabic: s.isArabic)}',
                          style: TextStyle(
                            fontSize: 12,
                            color: isDark
                                ? Colors.white70
                                : const Color(0xFF475569),
                          ),
                        ),
                        if (prop.status == PropertyStatus.rejected &&
                            (prop.rejectionReason?.isNotEmpty ?? false)) ...[
                          const SizedBox(height: 6),
                          Text(
                            '${s.tr('سبب الرفض:', 'Reason:')} ${prop.rejectionReason}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppTheme.danger,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
            ],
            const SizedBox(height: 16),
            TextButton.icon(
              onPressed: () => context.read<AuthCubit>().signOut(),
              icon: const Icon(Icons.logout_rounded, color: AppTheme.danger),
              label: Text(
                s.signOut,
                style: const TextStyle(
                  color: AppTheme.danger,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
