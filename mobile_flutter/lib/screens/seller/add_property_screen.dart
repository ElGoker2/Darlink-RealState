import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/utils/error_formatter.dart';
import '../../models/models.dart';
import '../../services/arkan_repository.dart';
import '../../theme/app_theme.dart';
import '../widgets/common_widgets.dart';

class AddPropertyScreen extends StatefulWidget {
  const AddPropertyScreen({
    super.key,
    required this.currentUser,
    this.onSubmitted,
  });

  final ProfileModel currentUser;
  final VoidCallback? onSubmitted;

  @override
  State<AddPropertyScreen> createState() => _AddPropertyScreenState();
}

class _AddPropertyScreenState extends State<AddPropertyScreen> {
  final _formKey = GlobalKey<FormState>();
  final _picker = ImagePicker();

  final _titleCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _priceCtrl = TextEditingController();
  final _areaCtrl = TextEditingController();
  final _roomsCtrl = TextEditingController(text: '3');
  final _bathsCtrl = TextEditingController(text: '2');
  final _floorCtrl = TextEditingController(text: '2');
  final _cityCtrl = TextEditingController();
  final _districtCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();

  PropertyType _propertyType = PropertyType.apartment;
  PaymentTerms _paymentTerms = PaymentTerms.cashOrInstallments;
  FinishingStatus _finishing = FinishingStatus.superLux;
  String _orientation = EnumMappers.orientations.first;

  final List<PickedPropertyImage> _images = [];
  bool _submitting = false;
  String? _error;
  String? _successMessage;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _descCtrl.dispose();
    _priceCtrl.dispose();
    _areaCtrl.dispose();
    _roomsCtrl.dispose();
    _bathsCtrl.dispose();
    _floorCtrl.dispose();
    _cityCtrl.dispose();
    _districtCtrl.dispose();
    _addressCtrl.dispose();
    super.dispose();
  }

  String _detectMime(String path) {
    final lower = path.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }

  Future<void> _pickImages() async {
    final s = AppStrings.of(context);
    try {
      final picked = await _picker.pickMultiImage(
        imageQuality: 85,
        maxWidth: 1600,
      );
      if (picked.isEmpty) return;

      final added = <PickedPropertyImage>[];
      for (final xFile in picked) {
        final file = File(xFile.path);
        final bytes = await file.length();
        if (bytes > ArkanRepository.maxImageBytes) {
          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: AppTheme.warning,
              content: Text(
                s.tr(
                  'تم تجاهل صورة لأن حجمها أكبر من 5 ميجابايت: ${xFile.name}',
                  'Skipped image over 5MB: ${xFile.name}',
                ),
              ),
            ),
          );
          continue;
        }
        added.add(
          PickedPropertyImage(
            file: file,
            mimeType: _detectMime(xFile.path),
          ),
        );
      }

      if (!mounted || added.isEmpty) return;
      setState(() {
        _images.addAll(added);
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = formatSupabaseError(e));
    }
  }

  Future<void> _submit() async {
    final s = AppStrings.of(context);
    if (widget.currentUser.isBanned) {
      setState(() => _error = s.bannedBanner);
      return;
    }

    if (!(_formKey.currentState?.validate() ?? false)) return;

    if (_images.isEmpty) {
      setState(() {
        _error = s.tr(
          'يرجى إضافة صورة واحدة على الأقل للعقار (JPG / PNG / WebP بحد أقصى 5 ميجابايت).',
          'Please attach at least one property photo (JPG / PNG / WebP, max 5MB).',
        );
      });
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
      _successMessage = null;
    });

    try {
      final repo = context.read<ArkanRepository>();
      await repo.submitPropertyWithImages(
        title: _titleCtrl.text,
        description: _descCtrl.text,
        propertyType: _propertyType,
        price: double.parse(_priceCtrl.text.trim()),
        paymentTerms: _paymentTerms,
        areaSqm: double.parse(_areaCtrl.text.trim()),
        rooms: int.parse(_roomsCtrl.text.trim()),
        bathrooms: int.parse(_bathsCtrl.text.trim()),
        floorNumber: int.tryParse(_floorCtrl.text.trim()) ?? 0,
        finishingStatus: _finishing,
        city: _cityCtrl.text,
        district: _districtCtrl.text,
        fullAddress: _addressCtrl.text,
        orientation: _orientation,
        images: _images,
      );

      if (!mounted) return;
      _formKey.currentState?.reset();
      _titleCtrl.clear();
      _descCtrl.clear();
      _priceCtrl.clear();
      _areaCtrl.clear();
      _cityCtrl.clear();
      _districtCtrl.clear();
      _addressCtrl.clear();
      setState(() {
        _images.clear();
        _submitting = false;
        _successMessage = s.tr(
          'تم إرسال العقار بنجاح وهو الآن بانتظار مراجعة الإدارة قبل النشر.',
          'Property submitted and is now pending admin review before publishing.',
        );
      });
      widget.onSubmitted?.call();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _error = formatSupabaseError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          s.tr('إضافة عقار جديد', 'List a New Property'),
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
        ),
        actions: const [QuickPreferenceActions()],
      ),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
          children: [
            if (widget.currentUser.isBanned)
              ErrorBanner(message: s.bannedBanner),
            if (_error != null) ErrorBanner(message: _error!),
            if (_successMessage != null)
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
                child: Row(
                  children: [
                    const Icon(
                      Icons.check_circle_outline_rounded,
                      color: AppTheme.success,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _successMessage!,
                        style: const TextStyle(
                          color: AppTheme.success,
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ArkanSurfaceCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    s.tr('البيانات الأساسية', 'Basic Information'),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _titleCtrl,
                    decoration: InputDecoration(
                      labelText: s.tr('عنوان الإعلان', 'Listing Title'),
                    ),
                    validator: (v) => (v == null || v.trim().length < 4)
                        ? s.tr(
                            'أدخل عنواناً واضحاً لا يقل عن 4 أحرف.',
                            'Enter a clear title (min 4 chars).',
                          )
                        : null,
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<PropertyType>(
                    initialValue: _propertyType,
                    decoration: InputDecoration(
                      labelText: s.tr('نوع العقار', 'Property Type'),
                    ),
                    items: PropertyType.values
                        .map(
                          (t) => DropdownMenuItem(
                            value: t,
                            child: Text(
                              EnumMappers.propertyTypeLabel(
                                t,
                                isArabic: s.isArabic,
                              ),
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setState(() => _propertyType = v);
                    },
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _priceCtrl,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: s.tr('السعر (ج.م)', 'Price (EGP)'),
                          ),
                          validator: (v) {
                            final n = double.tryParse((v ?? '').trim());
                            if (n == null || n <= 0) {
                              return s.tr('سعر غير صحيح', 'Invalid price');
                            }
                            return null;
                          },
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextFormField(
                          controller: _areaCtrl,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: s.tr('المساحة (م²)', 'Area (m²)'),
                          ),
                          validator: (v) {
                            final n = double.tryParse((v ?? '').trim());
                            if (n == null || n <= 0) {
                              return s.tr('مساحة غير صحيحة', 'Invalid area');
                            }
                            return null;
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<PaymentTerms>(
                    initialValue: _paymentTerms,
                    decoration: InputDecoration(
                      labelText: s.tr('طريقة السداد', 'Payment Terms'),
                    ),
                    items: PaymentTerms.values
                        .map(
                          (t) => DropdownMenuItem(
                            value: t,
                            child: Text(
                              EnumMappers.paymentTermsLabel(
                                t,
                                isArabic: s.isArabic,
                              ),
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setState(() => _paymentTerms = v);
                    },
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            ArkanSurfaceCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    s.tr('المواصفات والموقع', 'Specs & Location'),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _roomsCtrl,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: s.tr('الغرف', 'Rooms'),
                          ),
                          validator: (v) =>
                              (int.tryParse((v ?? '').trim()) ?? -1) < 0
                                  ? s.tr('غير صحيح', 'Invalid')
                                  : null,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextFormField(
                          controller: _bathsCtrl,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: s.tr('الحمامات', 'Baths'),
                          ),
                          validator: (v) =>
                              (int.tryParse((v ?? '').trim()) ?? -1) < 0
                                  ? s.tr('غير صحيح', 'Invalid')
                                  : null,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextFormField(
                          controller: _floorCtrl,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: s.tr('الطابق', 'Floor'),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<FinishingStatus>(
                          initialValue: _finishing,
                          decoration: InputDecoration(
                            labelText: s.tr('التشطيب', 'Finishing'),
                          ),
                          items: FinishingStatus.values
                              .map(
                                (f) => DropdownMenuItem(
                                  value: f,
                                  child: Text(
                                    EnumMappers.finishingLabel(
                                      f,
                                      isArabic: s.isArabic,
                                    ),
                                  ),
                                ),
                              )
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setState(() => _finishing = v);
                          },
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: _orientation,
                          decoration: InputDecoration(
                            labelText: s.tr('الواجهة', 'Orientation'),
                          ),
                          items: EnumMappers.orientations
                              .map(
                                (o) => DropdownMenuItem(
                                  value: o,
                                  child: Text(o),
                                ),
                              )
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setState(() => _orientation = v);
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _cityCtrl,
                          decoration: InputDecoration(
                            labelText: s.tr('المدينة', 'City'),
                          ),
                          validator: (v) => (v == null || v.trim().isEmpty)
                              ? s.tr('المدينة مطلوبة', 'Required')
                              : null,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextFormField(
                          controller: _districtCtrl,
                          decoration: InputDecoration(
                            labelText: s.tr('الحي / المنطقة', 'District'),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _addressCtrl,
                    decoration: InputDecoration(
                      labelText: s.tr('العنوان التفصيلي', 'Full Address'),
                    ),
                    validator: (v) => (v == null || v.trim().isEmpty)
                        ? s.tr('العنوان مطلوب', 'Required')
                        : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _descCtrl,
                    minLines: 3,
                    maxLines: 5,
                    decoration: InputDecoration(
                      labelText: s.tr(
                        'وصف العقار (بدون أرقام هاتف أو روابط)',
                        'Description (no phone numbers or links)',
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            ArkanSurfaceCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        s.tr(
                          'صور العقار (${_images.length})',
                          'Property Photos (${_images.length})',
                        ),
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      OutlinedButton.icon(
                        onPressed: _submitting ? null : _pickImages,
                        icon: const Icon(Icons.add_photo_alternate_outlined, size: 18),
                        label: Text(s.tr('اختيار صور', 'Add Photos')),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    s.tr(
                      'تأكد من خلو الصور من أي أرقام هاتف أو شعارات خارجية لتسريع الموافقة (JPG / PNG / WebP حتى 5 ميجابايت).',
                      'Ensure photos do not contain phone numbers or watermarks for faster approval (JPG/PNG/WebP max 5MB).',
                    ),
                    style: TextStyle(
                      fontSize: 11.5,
                      color: isDark ? Colors.white60 : const Color(0xFF64748B),
                    ),
                  ),
                  if (_images.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    SizedBox(
                      height: 110,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: _images.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 10),
                        itemBuilder: (_, i) {
                          final item = _images[i];
                          return Stack(
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(14),
                                child: Image.file(
                                  item.file,
                                  width: 110,
                                  height: 110,
                                  fit: BoxFit.cover,
                                ),
                              ),
                              PositionedDirectional(
                                top: 4,
                                end: 4,
                                child: InkWell(
                                  onTap: () => setState(
                                    () => _images.removeAt(i),
                                  ),
                                  child: Container(
                                    padding: const EdgeInsets.all(4),
                                    decoration: const BoxDecoration(
                                      color: Colors.black54,
                                      shape: BoxShape.circle,
                                    ),
                                    child: const Icon(
                                      Icons.close_rounded,
                                      size: 14,
                                      color: Colors.white,
                                    ),
                                  ),
                                ),
                              ),
                              if (i == 0)
                                PositionedDirectional(
                                  bottom: 4,
                                  start: 4,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 6,
                                      vertical: 2,
                                    ),
                                    decoration: BoxDecoration(
                                      color: AppTheme.teal600,
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(
                                      s.tr('رئيسية', 'Cover'),
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          );
                        },
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 18),
            ElevatedButton.icon(
              onPressed: _submitting ? null : _submit,
              icon: _submitting
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.cloud_upload_outlined, size: 20),
              label: Text(
                _submitting
                    ? s.tr('جارٍ رفع العقار والصور...', 'Uploading listing...')
                    : s.tr('إرسال للمراجعة والنشر', 'Submit for Review'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
