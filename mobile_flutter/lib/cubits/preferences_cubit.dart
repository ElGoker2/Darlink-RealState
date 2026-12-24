import 'package:equatable/equatable.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shared_preferences/shared_preferences.dart';

class PreferencesState extends Equatable {
  const PreferencesState({
    required this.locale,
    required this.themeMode,
  });

  final Locale locale;
  final ThemeMode themeMode;

  bool get isArabic => locale.languageCode == 'ar';
  bool get isDark => themeMode == ThemeMode.dark;

  PreferencesState copyWith({
    Locale? locale,
    ThemeMode? themeMode,
  }) {
    return PreferencesState(
      locale: locale ?? this.locale,
      themeMode: themeMode ?? this.themeMode,
    );
  }

  @override
  List<Object?> get props => [locale.languageCode, themeMode];
}

class PreferencesCubit extends Cubit<PreferencesState> {
  PreferencesCubit({
    Locale initialLocale = const Locale('ar'),
    ThemeMode initialThemeMode = ThemeMode.dark,
  }) : super(
          PreferencesState(
            locale: initialLocale,
            themeMode: initialThemeMode,
          ),
        );

  static const String _langKey = 'arkan_mobile_lang';
  static const String _themeKey = 'arkan_mobile_theme';

  Future<void> loadPreferences() async {
    final prefs = await SharedPreferences.getInstance();
    final lang = prefs.getString(_langKey) ?? 'ar';
    final theme = prefs.getString(_themeKey) ?? 'dark';

    emit(
      PreferencesState(
        locale: Locale(lang == 'en' ? 'en' : 'ar'),
        themeMode: theme == 'light' ? ThemeMode.light : ThemeMode.dark,
      ),
    );
  }

  Future<void> toggleLocale() async {
    final next = state.isArabic ? const Locale('en') : const Locale('ar');
    emit(state.copyWith(locale: next));
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_langKey, next.languageCode);
  }

  Future<void> setLocale(Locale locale) async {
    emit(state.copyWith(locale: locale));
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_langKey, locale.languageCode);
  }

  Future<void> toggleTheme() async {
    final next =
        state.themeMode == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark;
    emit(state.copyWith(themeMode: next));
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_themeKey, next == ThemeMode.light ? 'light' : 'dark');
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    emit(state.copyWith(themeMode: mode));
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_themeKey, mode == ThemeMode.light ? 'light' : 'dark');
  }
}
