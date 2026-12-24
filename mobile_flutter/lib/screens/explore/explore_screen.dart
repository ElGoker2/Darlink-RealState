import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/utils/formatters.dart';
import '../../cubits/properties_cubit.dart';
import '../../models/models.dart';
import '../../theme/app_theme.dart';
import '../widgets/common_widgets.dart';
import 'property_details_screen.dart';

class ExploreScreen extends StatefulWidget {
  const ExploreScreen({
    super.key,
    required this.onRequestSignIn,
    this.currentUser,
  });

  final ProfileModel? currentUser;
  final VoidCallback onRequestSignIn;

  @override
  State<ExploreScreen> createState() => _ExploreScreenState();
}

class _ExploreScreenState extends State<ExploreScreen> {
  final _cityCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    final cubit = context.read<PropertiesCubit>();
    if (cubit.state.items.isEmpty && !cubit.state.loading) {
      cubit.load();
    }
  }

  @override
  void dispose() {
    _cityCtrl.dispose();
    super.dispose();
  }

  void _openFilterSheet(PropertyFilterModel current) {
    final s = AppStrings.of(context);
    var draft = current;
    final cityCtrl = TextEditingController(text: current.city);
    final minPriceCtrl = TextEditingController(
      text: current.minPrice?.toStringAsFixed(0) ?? '',
    );
    final maxPriceCtrl = TextEditingController(
      text: current.maxPrice?.toStringAsFixed(0) ?? '',
    );
    final minRoomsCtrl = TextEditingController(
      text: current.minRooms?.toString() ?? '',
    );

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return Padding(
              padding: EdgeInsets.only(
                left: 20,
                right: 20,
                top: 4,
                bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
              ),
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          s.tr('تصفية العقارات', 'Filter Properties'),
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        TextButton(
                          onPressed: () {
                            cityCtrl.clear();
                            minPriceCtrl.clear();
                            maxPriceCtrl.clear();
                            minRoomsCtrl.clear();
                            setModalState(
                              () => draft = const PropertyFilterModel(),
                            );
                          },
                          child: Text(s.reset),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: cityCtrl,
                      decoration: InputDecoration(
                        labelText: s.tr('المدينة / المنطقة', 'City'),
                        prefixIcon: const Icon(Icons.location_city_rounded),
                      ),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<PropertyType?>(
                      initialValue: draft.propertyType,
                      decoration: InputDecoration(
                        labelText: s.tr('نوع العقار', 'Property Type'),
                      ),
                      items: [
                        DropdownMenuItem(value: null, child: Text(s.all)),
                        ...PropertyType.values.map(
                          (t) => DropdownMenuItem(
                            value: t,
                            child: Text(
                              EnumMappers.propertyTypeLabel(
                                t,
                                isArabic: s.isArabic,
                              ),
                            ),
                          ),
                        ),
                      ],
                      onChanged: (v) => setModalState(() {
                        draft = draft.copyWith(
                          propertyType: v,
                          clearType: v == null,
                        );
                      }),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String?>(
                      initialValue: draft.orientation,
                      decoration: InputDecoration(
                        labelText: s.tr('الواجهة', 'Orientation'),
                      ),
                      items: [
                        DropdownMenuItem(value: null, child: Text(s.all)),
                        ...EnumMappers.orientations.map(
                          (o) => DropdownMenuItem(value: o, child: Text(o)),
                        ),
                      ],
                      onChanged: (v) => setModalState(() {
                        draft = draft.copyWith(
                          orientation: v,
                          clearOrientation: v == null,
                        );
                      }),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: minPriceCtrl,
                            keyboardType: TextInputType.number,
                            decoration: InputDecoration(
                              labelText: s.tr('أقل سعر', 'Min Price'),
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: maxPriceCtrl,
                            keyboardType: TextInputType.number,
                            decoration: InputDecoration(
                              labelText: s.tr('أعلى سعر', 'Max Price'),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: minRoomsCtrl,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: s.tr('أقل عدد غرف', 'Min Rooms'),
                      ),
                    ),
                    const SizedBox(height: 18),
                    ElevatedButton(
                      onPressed: () {
                        final applied = PropertyFilterModel(
                          city: cityCtrl.text.trim(),
                          propertyType: draft.propertyType,
                          orientation: draft.orientation,
                          minPrice: double.tryParse(minPriceCtrl.text.trim()),
                          maxPrice: double.tryParse(maxPriceCtrl.text.trim()),
                          minRooms: int.tryParse(minRoomsCtrl.text.trim()),
                        );
                        _cityCtrl.text = applied.city;
                        context.read<PropertiesCubit>().applyFilters(applied);
                        Navigator.of(ctx).pop();
                      },
                      child: Text(s.tr('تطبيق التصفية', 'Apply Filters')),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            const ArkanBrandMark(size: 34),
            const SizedBox(width: 10),
            Text(
              s.brandFull,
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
            ),
          ],
        ),
        actions: [
          if (widget.currentUser == null)
            TextButton(
              onPressed: widget.onRequestSignIn,
              child: Text(
                s.signIn,
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
          const QuickPreferenceActions(),
        ],
      ),
      body: BlocBuilder<PropertiesCubit, PropertiesState>(
        builder: (context, state) {
          return Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _cityCtrl,
                        textInputAction: TextInputAction.search,
                        onSubmitted: (val) => context
                            .read<PropertiesCubit>()
                            .applyFilters(state.filters.copyWith(city: val)),
                        decoration: InputDecoration(
                          hintText: s.tr(
                            'ابحث بالمدينة (مثال: القاهرة الجديدة)',
                            'Search by city...',
                          ),
                          prefixIcon: const Icon(Icons.search_rounded, size: 20),
                          suffixIcon: _cityCtrl.text.isNotEmpty
                              ? IconButton(
                                  icon: const Icon(Icons.clear_rounded, size: 18),
                                  onPressed: () {
                                    _cityCtrl.clear();
                                    context.read<PropertiesCubit>().applyFilters(
                                          state.filters.copyWith(city: ''),
                                        );
                                  },
                                )
                              : null,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    InkWell(
                      onTap: () => _openFilterSheet(state.filters),
                      borderRadius: BorderRadius.circular(14),
                      child: Container(
                        height: 48,
                        width: 48,
                        decoration: BoxDecoration(
                          gradient:
                              state.filters.hasFilters ? AppTheme.brandGradient : null,
                          color: state.filters.hasFilters
                              ? null
                              : AppTheme.teal500.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: AppTheme.teal500.withValues(alpha: 0.35),
                          ),
                        ),
                        child: Icon(
                          Icons.tune_rounded,
                          color: state.filters.hasFilters
                              ? Colors.white
                              : AppTheme.teal500,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              SizedBox(
                height: 38,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  children: [
                    Padding(
                      padding: const EdgeInsetsDirectional.only(end: 8),
                      child: ChoiceChip(
                        label: Text(s.all),
                        selected: state.filters.propertyType == null,
                        onSelected: (_) => context
                            .read<PropertiesCubit>()
                            .applyFilters(
                              state.filters.copyWith(clearType: true),
                            ),
                      ),
                    ),
                    ...PropertyType.values.map(
                      (type) => Padding(
                        padding: const EdgeInsetsDirectional.only(end: 8),
                        child: ChoiceChip(
                          label: Text(
                            EnumMappers.propertyTypeLabel(
                              type,
                              isArabic: s.isArabic,
                            ),
                          ),
                          selected: state.filters.propertyType == type,
                          onSelected: (_) => context
                              .read<PropertiesCubit>()
                              .applyFilters(
                                state.filters.copyWith(propertyType: type),
                              ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              Expanded(
                child: RefreshIndicator(
                  onRefresh: () => context.read<PropertiesCubit>().refresh(),
                  child: _buildBody(context, state),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildBody(BuildContext context, PropertiesState state) {
    final s = AppStrings.of(context);
    if (state.loading && state.items.isEmpty) {
      return const ArkanShimmerList(itemHeight: 240);
    }

    if (state.error != null && state.items.isEmpty) {
      return ListView(
        padding: const EdgeInsets.all(16),
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          ErrorBanner(
            message: state.error!,
            onRetry: () => context.read<PropertiesCubit>().refresh(),
          ),
        ],
      );
    }

    if (state.items.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          SizedBox(
            height: 360,
            child: EmptyStateCard(
              icon: Icons.home_work_outlined,
              title: s.tr(
                'لا توجد عقارات مطابقة حالياً',
                'No matching properties found',
              ),
              subtitle: s.tr(
                'جرّب تعديل الفلاتر أو اسحب للأسفل لتحديث القائمة.',
                'Try adjusting your filters or pull down to refresh.',
              ),
              action: state.filters.hasFilters
                  ? OutlinedButton(
                      onPressed: () {
                        _cityCtrl.clear();
                        context.read<PropertiesCubit>().resetFilters();
                      },
                      child: Text(s.reset),
                    )
                  : null,
            ),
          ),
        ],
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
      physics: const AlwaysScrollableScrollPhysics(),
      itemCount: state.items.length + (state.error != null ? 1 : 0),
      separatorBuilder: (_, __) => const SizedBox(height: 14),
      itemBuilder: (context, index) {
        if (state.error != null && index == 0) {
          return ErrorBanner(
            message: state.error!,
            onRetry: () => context.read<PropertiesCubit>().refresh(),
            margin: EdgeInsets.zero,
          );
        }
        final prop = state.items[state.error != null ? index - 1 : index];
        return _PropertyCard(
          property: prop,
          onTap: () {
            Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => PropertyDetailsScreen(
                  property: prop,
                  currentUser: widget.currentUser,
                  onRequestSignIn: widget.onRequestSignIn,
                ),
              ),
            );
          },
        );
      },
    );
  }
}

class _PropertyCard extends StatelessWidget {
  const _PropertyCard({
    required this.property,
    required this.onTap,
  });

  final PropertyModel property;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cover = property.coverUrl;

    return ArkanSurfaceCard(
      padding: EdgeInsets.zero,
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ClipRRect(
            borderRadius: const BorderRadius.vertical(top: Radius.circular(18)),
            child: AspectRatio(
              aspectRatio: 16 / 9,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (cover != null && cover.isNotEmpty)
                    CachedNetworkImage(
                      imageUrl: cover,
                      fit: BoxFit.cover,
                      placeholder: (_, __) => Container(
                        color: isDark
                            ? const Color(0xFF1E293B)
                            : const Color(0xFFE2E8F0),
                        child: const Center(
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                      ),
                      errorWidget: (_, __, ___) => _imagePlaceholder(isDark),
                    )
                  else
                    _imagePlaceholder(isDark),
                  PositionedDirectional(
                    top: 10,
                    start: 10,
                    child: StatusPill(
                      label: EnumMappers.propertyTypeLabel(
                        property.propertyType,
                        isArabic: s.isArabic,
                      ),
                      color: AppTheme.teal600,
                    ),
                  ),
                  if (property.images.length > 1)
                    PositionedDirectional(
                      bottom: 10,
                      end: 10,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.65),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              Icons.photo_library_outlined,
                              color: Colors.white,
                              size: 13,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              '${property.images.length}',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Text(
                        property.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      AppFormatters.formatPrice(
                        property.price,
                        isArabic: s.isArabic,
                      ),
                      style: const TextStyle(
                        color: AppTheme.teal500,
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Icon(
                      Icons.location_on_outlined,
                      size: 15,
                      color: isDark ? Colors.white60 : const Color(0xFF64748B),
                    ),
                    const SizedBox(width: 4),
                    Expanded(
                      child: Text(
                        '${property.city}${property.district.isNotEmpty ? ' • ${property.district}' : ''}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12.5,
                          color:
                              isDark ? Colors.white70 : const Color(0xFF475569),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 12,
                  runSpacing: 6,
                  children: [
                    _SpecMini(
                      icon: Icons.square_foot_rounded,
                      text: AppFormatters.formatArea(
                        property.areaSqm,
                        isArabic: s.isArabic,
                      ),
                    ),
                    _SpecMini(
                      icon: Icons.bed_outlined,
                      text: '${property.rooms} ${s.tr('غرف', 'Rooms')}',
                    ),
                    _SpecMini(
                      icon: Icons.bathtub_outlined,
                      text: '${property.bathrooms} ${s.tr('حمام', 'Bath')}',
                    ),
                    _SpecMini(
                      icon: Icons.compass_calibration_outlined,
                      text: property.orientation,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _imagePlaceholder(bool isDark) {
    return Container(
      color: isDark ? const Color(0xFF1E293B) : const Color(0xFFE2E8F0),
      alignment: Alignment.center,
      child: Icon(
        Icons.apartment_rounded,
        size: 42,
        color: isDark ? Colors.white24 : Colors.black26,
      ),
    );
  }
}

class _SpecMini extends StatelessWidget {
  const _SpecMini({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).brightness == Brightness.dark
        ? Colors.white70
        : const Color(0xFF334155);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: AppTheme.teal500),
        const SizedBox(width: 4),
        Text(
          text,
          style: TextStyle(
            fontSize: 12,
            color: color,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }
}
