import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../core/utils/error_formatter.dart';
import '../models/models.dart';
import '../services/arkan_repository.dart';

class AdminState extends Equatable {
  const AdminState({
    this.properties = const [],
    this.conversations = const [],
    this.notifications = const [],
    this.tickets = const [],
    this.loading = false,
    this.error,
  });

  final List<PropertyModel> properties;
  final List<ConversationModel> conversations;
  final List<NotificationModel> notifications;
  final List<SupportTicketModel> tickets;
  final bool loading;
  final String? error;

  int get pendingPropertiesCount =>
      properties.where((p) => p.status == PropertyStatus.pendingReview).length;

  int get unreadNotificationsCount =>
      notifications.where((n) => !n.isRead).length;

  int get openTicketsCount => tickets
      .where(
        (t) =>
            t.status == SupportTicketStatus.open ||
            t.status == SupportTicketStatus.inProgress,
      )
      .length;

  AdminState copyWith({
    List<PropertyModel>? properties,
    List<ConversationModel>? conversations,
    List<NotificationModel>? notifications,
    List<SupportTicketModel>? tickets,
    bool? loading,
    String? error,
    bool clearError = false,
  }) {
    return AdminState(
      properties: properties ?? this.properties,
      conversations: conversations ?? this.conversations,
      notifications: notifications ?? this.notifications,
      tickets: tickets ?? this.tickets,
      loading: loading ?? this.loading,
      error: clearError ? null : (error ?? this.error),
    );
  }

  @override
  List<Object?> get props => [
        properties,
        conversations,
        notifications,
        tickets,
        loading,
        error,
      ];
}

class AdminCubit extends Cubit<AdminState> {
  AdminCubit(this._repository) : super(const AdminState());

  final ArkanRepository _repository;

  Future<void> refreshAll() async {
    emit(state.copyWith(loading: true, clearError: true));
    final errors = <String>[];

    var props = state.properties;
    var convs = state.conversations;
    var notifs = state.notifications;
    var tickets = state.tickets;

    await Future.wait([
      () async {
        try {
          props = await _repository.fetchAllPropertiesAdmin();
        } catch (e) {
          errors.add('properties: ${formatSupabaseError(e)}');
        }
      }(),
      () async {
        try {
          convs = await _repository.fetchAllConversationsAdmin();
        } catch (e) {
          errors.add('conversations: ${formatSupabaseError(e)}');
        }
      }(),
      () async {
        try {
          notifs = await _repository.fetchNotifications();
        } catch (e) {
          errors.add('notifications: ${formatSupabaseError(e)}');
        }
      }(),
      () async {
        try {
          tickets = await _repository.fetchSupportTickets();
        } catch (e) {
          errors.add('support_tickets: ${formatSupabaseError(e)}');
        }
      }(),
    ]);

    emit(
      state.copyWith(
        properties: props,
        conversations: convs,
        notifications: notifs,
        tickets: tickets,
        loading: false,
        error: errors.isEmpty ? null : errors.join('\n'),
        clearError: errors.isEmpty,
      ),
    );
  }

  Future<String?> reviewProperty({
    required String propertyId,
    required PropertyStatus decision,
    String? rejectionReason,
    required bool imagesCheckedNoPhone,
  }) async {
    try {
      await _repository.reviewProperty(
        propertyId: propertyId,
        decision: decision,
        rejectionReason: rejectionReason,
        imagesCheckedNoPhone: imagesCheckedNoPhone,
      );
      await refreshAll();
      return null;
    } catch (e) {
      return formatSupabaseError(e);
    }
  }

  Future<String?> deleteProperty(String propertyId) async {
    try {
      await _repository.deleteProperty(propertyId);
      emit(
        state.copyWith(
          properties:
              state.properties.where((p) => p.id != propertyId).toList(),
        ),
      );
      return null;
    } catch (e) {
      return formatSupabaseError(e);
    }
  }

  Future<({UserPrivateDetailsModel? details, String? error})>
      revealOwnerPrivateDetails(String ownerId) async {
    try {
      final details = await _repository.fetchOwnerPrivateDetails(ownerId);
      return (details: details, error: null);
    } catch (e) {
      return (details: null, error: formatSupabaseError(e));
    }
  }

  /// Explicit Close / Pause / Resume / Reopen chat action with immediate UI sync.
  Future<({ConversationModel? updated, String? error})>
      updateConversationStatus({
    required String conversationId,
    required ConversationStatus status,
  }) async {
    try {
      final updated = await _repository.updateConversationStatus(
        conversationId: conversationId,
        status: status,
      );
      final list = state.conversations.map((c) {
        if (c.id == conversationId) {
          return c.copyWith(status: updated.status);
        }
        return c;
      }).toList();
      emit(state.copyWith(conversations: list));
      final hydrated = list.firstWhere(
        (c) => c.id == conversationId,
        orElse: () => updated,
      );
      return (updated: hydrated, error: null);
    } catch (e) {
      return (updated: null, error: formatSupabaseError(e));
    }
  }

  Future<String?> setAdminJoined({
    required String conversationId,
    required bool joined,
  }) async {
    try {
      await _repository.setAdminJoined(
        conversationId: conversationId,
        joined: joined,
      );
      final list = state.conversations.map((c) {
        if (c.id == conversationId) return c.copyWith(adminJoined: joined);
        return c;
      }).toList();
      emit(state.copyWith(conversations: list));
      return null;
    } catch (e) {
      return formatSupabaseError(e);
    }
  }

  Future<String?> markNotificationRead(String id) async {
    try {
      await _repository.markNotificationRead(id);
      final list = state.notifications.map((n) {
        if (n.id == id) return n.copyWith(isRead: true);
        return n;
      }).toList();
      emit(state.copyWith(notifications: list));
      return null;
    } catch (e) {
      return formatSupabaseError(e);
    }
  }

  Future<String?> updateSupportTicket({
    required String ticketId,
    required SupportTicketStatus status,
    String? adminNotes,
  }) async {
    try {
      await _repository.updateSupportTicket(
        ticketId: ticketId,
        status: status,
        adminNotes: adminNotes,
      );
      await refreshAll();
      return null;
    } catch (e) {
      return formatSupabaseError(e);
    }
  }
}
