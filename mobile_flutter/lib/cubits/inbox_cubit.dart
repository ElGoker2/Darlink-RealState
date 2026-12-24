import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/config/supabase_config.dart';
import '../core/utils/error_formatter.dart';
import '../models/models.dart';
import '../services/arkan_repository.dart';

class InboxState extends Equatable {
  const InboxState({
    this.conversations = const [],
    this.unreadCounts = const {},
    this.lastSeenMap = const {},
    this.loading = false,
    this.error,
    this.activeConversationId,
  });

  final List<ConversationModel> conversations;
  final Map<String, int> unreadCounts;
  final Map<String, DateTime> lastSeenMap;
  final bool loading;
  final String? error;
  final String? activeConversationId;

  int get totalUnread =>
      unreadCounts.values.fold<int>(0, (sum, count) => sum + count);

  int unreadFor(String conversationId) => unreadCounts[conversationId] ?? 0;

  InboxState copyWith({
    List<ConversationModel>? conversations,
    Map<String, int>? unreadCounts,
    Map<String, DateTime>? lastSeenMap,
    bool? loading,
    String? error,
    bool clearError = false,
    String? activeConversationId,
    bool clearActiveConversation = false,
  }) {
    return InboxState(
      conversations: conversations ?? this.conversations,
      unreadCounts: unreadCounts ?? this.unreadCounts,
      lastSeenMap: lastSeenMap ?? this.lastSeenMap,
      loading: loading ?? this.loading,
      error: clearError ? null : (error ?? this.error),
      activeConversationId: clearActiveConversation
          ? null
          : (activeConversationId ?? this.activeConversationId),
    );
  }

  @override
  List<Object?> get props => [
        conversations,
        unreadCounts,
        lastSeenMap,
        loading,
        error,
        activeConversationId,
      ];
}

class InboxCubit extends Cubit<InboxState> {
  InboxCubit(this._repository) : super(const InboxState());

  final ArkanRepository _repository;
  RealtimeChannel? _channel;
  String? _userId;
  final Set<String> _seenMessageIds = <String>{};

  Future<void> startForUser(String userId) async {
    if (_userId == userId && _channel != null) {
      await refresh();
      return;
    }

    await stop();
    _userId = userId;
    _seenMessageIds.clear();

    final lastSeen = await _repository.loadLastSeenMap(userId);
    emit(state.copyWith(lastSeenMap: lastSeen, clearError: true));

    await refresh();

    _channel = _repository.subscribeUserInbox(
      userId: userId,
      onMessageInsert: _handleIncomingMessage,
      onConversationChange: () {
        refresh(silent: true);
      },
    );
  }

  Future<void> stop() async {
    final ch = _channel;
    _channel = null;
    _userId = null;
    _seenMessageIds.clear();
    if (ch != null) {
      try {
        await SupabaseConfig.client.removeChannel(ch);
      } catch (_) {}
    }
    emit(const InboxState());
  }

  Future<void> refresh({bool silent = false}) async {
    final uid = _userId;
    if (uid == null) return;

    if (!silent) {
      emit(state.copyWith(loading: true, clearError: true));
    }

    try {
      final list = await _repository.fetchMyConversations();
      list.sort((a, b) => b.lastMessageAt.compareTo(a.lastMessageAt));

      final counts = await _repository.fetchUnreadCounts(
        userId: uid,
        conversationIds: list.map((c) => c.id).toList(),
        lastSeenMap: state.lastSeenMap,
      );

      final activeId = state.activeConversationId;
      if (activeId != null) {
        counts.remove(activeId);
      }

      emit(
        state.copyWith(
          conversations: list,
          unreadCounts: counts,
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

  void setActiveConversation(String? conversationId) {
    if (conversationId == null) {
      emit(state.copyWith(clearActiveConversation: true));
    } else {
      emit(state.copyWith(activeConversationId: conversationId));
    }
  }

  /// Marks a conversation as read using max(now, latestMessageTime) so minor
  /// client/server clock skew never re-triggers unread badges.
  Future<void> markConversationRead(
    String conversationId, {
    DateTime? upTo,
  }) async {
    final uid = _userId;
    if (uid == null) return;

    final now = DateTime.now().toUtc();
    final candidate = upTo?.toUtc();
    final target = (candidate != null && candidate.isAfter(now)) ? candidate : now;

    final nextSeen = Map<String, DateTime>.from(state.lastSeenMap);
    final prev = nextSeen[conversationId];
    if (prev == null || target.isAfter(prev)) {
      nextSeen[conversationId] = target;
    }

    final nextCounts = Map<String, int>.from(state.unreadCounts);
    nextCounts.remove(conversationId);

    emit(
      state.copyWith(
        lastSeenMap: nextSeen,
        unreadCounts: nextCounts,
      ),
    );
    await _repository.saveLastSeenMap(uid, nextSeen);
  }

  void _handleIncomingMessage(ChatMessageModel msg) {
    final uid = _userId;
    if (uid == null) return;
    if (msg.id.isNotEmpty && !_seenMessageIds.add(msg.id)) return;

    final convIndex =
        state.conversations.indexWhere((c) => c.id == msg.conversationId);

    if (convIndex == -1) {
      refresh(silent: true);
      return;
    }

    final updatedList = List<ConversationModel>.from(state.conversations);
    updatedList[convIndex] =
        updatedList[convIndex].copyWith(lastMessageAt: msg.createdAt);
    updatedList.sort((a, b) => b.lastMessageAt.compareTo(a.lastMessageAt));

    if (msg.senderId == uid) {
      emit(state.copyWith(conversations: updatedList));
      return;
    }

    if (state.activeConversationId == msg.conversationId) {
      emit(state.copyWith(conversations: updatedList));
      markConversationRead(msg.conversationId, upTo: msg.createdAt);
      return;
    }

    final nextCounts = Map<String, int>.from(state.unreadCounts);
    nextCounts[msg.conversationId] = (nextCounts[msg.conversationId] ?? 0) + 1;

    emit(
      state.copyWith(
        conversations: updatedList,
        unreadCounts: nextCounts,
      ),
    );
  }

  @override
  Future<void> close() async {
    await stop();
    return super.close();
  }
}
