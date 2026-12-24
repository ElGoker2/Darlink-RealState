import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/config/supabase_config.dart';
import '../core/utils/error_formatter.dart';
import '../models/models.dart';
import '../services/arkan_repository.dart';

sealed class AuthStatusState extends Equatable {
  const AuthStatusState();

  @override
  List<Object?> get props => [];
}

class AuthInitial extends AuthStatusState {
  const AuthInitial();
}

class AuthLoading extends AuthStatusState {
  const AuthLoading();
}

class AuthGuest extends AuthStatusState {
  const AuthGuest({this.notice});

  final String? notice;

  @override
  List<Object?> get props => [notice];
}

class AuthAuthenticated extends AuthStatusState {
  const AuthAuthenticated(this.profile);

  final ProfileModel profile;

  @override
  List<Object?> get props => [profile];
}

class AuthError extends AuthStatusState {
  const AuthError(this.message);

  final String message;

  @override
  List<Object?> get props => [message];
}

class AuthCubit extends Cubit<AuthStatusState> {
  AuthCubit(this._repository) : super(const AuthInitial());

  final ArkanRepository _repository;
  StreamSubscription<AuthState>? _authSubscription;
  bool _busyLoadingProfile = false;

  Future<void> initialize() async {
    emit(const AuthLoading());

    final currentSession = SupabaseConfig.client.auth.currentSession;
    if (currentSession != null) {
      await _loadProfileForUser(currentSession.user);
    } else {
      emit(const AuthGuest());
    }

    _authSubscription?.cancel();
    _authSubscription =
        SupabaseConfig.client.auth.onAuthStateChange.listen((data) async {
      final event = data.event;
      final session = data.session;

      if (event == AuthChangeEvent.signedOut || session == null) {
        emit(const AuthGuest());
        return;
      }

      if (event == AuthChangeEvent.signedIn ||
          event == AuthChangeEvent.tokenRefreshed ||
          event == AuthChangeEvent.userUpdated) {
        if (event == AuthChangeEvent.tokenRefreshed &&
            state is AuthAuthenticated) {
          return;
        }
        await _loadProfileForUser(session.user);
      }
    });
  }

  Future<void> _loadProfileForUser(User user) async {
    if (_busyLoadingProfile) return;
    _busyLoadingProfile = true;
    try {
      final profile = await _repository.fetchOrBootstrapProfile(user);
      emit(AuthAuthenticated(profile));
    } catch (e) {
      emit(AuthError(formatSupabaseError(e)));
    } finally {
      _busyLoadingProfile = false;
    }
  }

  Future<String?> signIn({
    required String email,
    required String password,
  }) async {
    try {
      final res = await _repository.signIn(email: email, password: password);
      if (res.user != null) {
        await _loadProfileForUser(res.user!);
      }
      return null;
    } catch (e) {
      return formatSupabaseError(e);
    }
  }

  Future<({String? error, bool needsEmailConfirmation})> signUp({
    required String email,
    required String password,
    required String fullName,
    required String role,
  }) async {
    try {
      final res = await _repository.signUp(
        email: email,
        password: password,
        fullName: fullName,
        role: role,
      );
      if (res.session != null && res.user != null) {
        await _loadProfileForUser(res.user!);
        return (error: null, needsEmailConfirmation: false);
      }
      return (error: null, needsEmailConfirmation: true);
    } catch (e) {
      return (error: formatSupabaseError(e), needsEmailConfirmation: false);
    }
  }

  Future<void> signOut() async {
    try {
      await _repository.signOut();
    } finally {
      emit(const AuthGuest());
    }
  }

  Future<void> refreshProfile() async {
    final user = SupabaseConfig.client.auth.currentUser;
    if (user == null) {
      emit(const AuthGuest());
      return;
    }
    await _loadProfileForUser(user);
  }

  void updateProfileLocally({
    String? fullName,
    String? avatarUrl,
    UserRole? role,
  }) {
    final current = state;
    if (current is AuthAuthenticated) {
      emit(
        AuthAuthenticated(
          current.profile.copyWith(
            fullName: fullName,
            avatarUrl: avatarUrl,
            role: role,
          ),
        ),
      );
    }
  }

  @override
  Future<void> close() async {
    await _authSubscription?.cancel();
    return super.close();
  }
}
