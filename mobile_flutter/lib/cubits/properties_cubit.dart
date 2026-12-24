import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../core/utils/error_formatter.dart';
import '../models/models.dart';
import '../services/arkan_repository.dart';

class PropertiesState extends Equatable {
  const PropertiesState({
    this.items = const [],
    this.filters = const PropertyFilterModel(),
    this.loading = false,
    this.error,
  });

  final List<PropertyModel> items;
  final PropertyFilterModel filters;
  final bool loading;
  final String? error;

  PropertiesState copyWith({
    List<PropertyModel>? items,
    PropertyFilterModel? filters,
    bool? loading,
    String? error,
    bool clearError = false,
  }) {
    return PropertiesState(
      items: items ?? this.items,
      filters: filters ?? this.filters,
      loading: loading ?? this.loading,
      error: clearError ? null : (error ?? this.error),
    );
  }

  @override
  List<Object?> get props => [items, filters, loading, error];
}

class PropertiesCubit extends Cubit<PropertiesState> {
  PropertiesCubit(this._repository) : super(const PropertiesState());

  final ArkanRepository _repository;

  Future<void> load({PropertyFilterModel? filters}) async {
    final activeFilters = filters ?? state.filters;
    emit(
      state.copyWith(
        filters: activeFilters,
        loading: true,
        clearError: true,
      ),
    );

    try {
      final list = await _repository.fetchApprovedProperties(activeFilters);
      emit(
        state.copyWith(
          items: list,
          loading: false,
          clearError: true,
        ),
      );
    } catch (e) {
      emit(
        state.copyWith(
          loading: false,
          error: formatSupabaseError(e),
        ),
      );
    }
  }

  Future<void> applyFilters(PropertyFilterModel filters) => load(filters: filters);

  Future<void> resetFilters() => load(filters: const PropertyFilterModel());

  Future<void> refresh() => load(filters: state.filters);
}
