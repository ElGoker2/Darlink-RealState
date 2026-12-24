import 'dart:convert';
import 'dart:io';

import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/config/supabase_config.dart';
import '../core/utils/anti_leak.dart';
import '../core/utils/error_formatter.dart';
import '../models/models.dart';

class PickedPropertyImage {
  const PickedPropertyImage({
    required this.file,
    required this.mimeType,
    this.hasPhoneWarning = false,
  });

  final File file;
  final String mimeType;
  final bool hasPhoneWarning;

  PickedPropertyImage copyWith({bool? hasPhoneWarning}) => PickedPropertyImage(
        file: file,
        mimeType: mimeType,
        hasPhoneWarning: hasPhoneWarning ?? this.hasPhoneWarning,
      );
}

class SendMessageResult {
  const SendMessageResult._({
    required this.blocked,
    this.reasons = const [],
    this.message,
  });

  const SendMessageResult.blocked(List<String> reasons)
      : this._(blocked: true, reasons: reasons);

  const SendMessageResult.sent(ChatMessageModel message)
      : this._(blocked: false, message: message);

  final bool blocked;
  final List<String> reasons;
  final ChatMessageModel? message;
}

/// Single unified repository communicating strictly through Supabase.instance.client.
class ArkanRepository {
  ArkanRepository();

  SupabaseClient get _client => SupabaseConfig.client;
  static const String _storageBucket = 'property-images';
  static const int maxImageBytes = 5 * 1024 * 1024;
  static const String _lastSeenPrefix = 'arkan_chat_last_seen_';

  // ---------------- AUTH & PROFILES ----------------

  Future<AuthResponse> signIn({
    required String email,
    required String password,
  }) {
    return _client.auth.signInWithPassword(
      email: email.trim(),
      password: password,
    );
  }

  Future<AuthResponse> signUp({
    required String email,
    required String password,
    required String fullName,
    required String role,
  }) {
    final safeRole = role == 'seller' ? 'seller' : 'buyer';
    return _client.auth.signUp(
      email: email.trim(),
      password: password,
      data: {
        'full_name': fullName.trim(),
        'role': safeRole,
      },
    );
  }

  Future<void> signOut() => _client.auth.signOut();

  Future<ProfileModel> fetchOrBootstrapProfile(User user) async {
    for (var attempt = 0; attempt < 3; attempt++) {
      final row = await _client
          .from('profiles')
          .select()
          .eq('id', user.id)
          .maybeSingle();

      if (row != null) {
        return ProfileModel.fromJson(row);
      }

      if (attempt < 2) {
        await Future<void>.delayed(const Duration(milliseconds: 400));
      }
    }

    final meta = user.userMetadata ?? const <String, dynamic>{};
    final rawRole = meta['role']?.toString() ?? 'buyer';
    final safeRole = rawRole == 'seller' ? 'seller' : 'buyer';
    final metaName = meta['full_name']?.toString().trim() ?? '';
    final fallbackName = metaName.isNotEmpty
        ? metaName
        : (user.email?.split('@').first ?? 'مستخدم أركان');

    final upserted = await _client
        .from('profiles')
        .upsert(
          {
            'id': user.id,
            'full_name': fallbackName,
            'role': safeRole,
          },
          onConflict: 'id',
        )
        .select()
        .single();

    return ProfileModel.fromJson(upserted);
  }

  Future<void> updateFullName(String fullName) async {
    final session = await SupabaseConfig.ensureActiveSession();
    await _client
        .from('profiles')
        .update({'full_name': fullName.trim()})
        .eq('id', session.user.id);
  }

  Future<void> updateAccountRole(UserRole role) async {
    if (role != UserRole.buyer && role != UserRole.seller) {
      throw ArgumentError('يُسمح للمستخدم العادي بالتبديل بين المشتري والبائع فقط.');
    }
    final session = await SupabaseConfig.ensureActiveSession();
    await _client
        .from('profiles')
        .update({'role': EnumMappers.roleToDb(role)})
        .eq('id', session.user.id);
  }

  Future<String> uploadAvatar(File file, String mimeType) async {
    final session = await SupabaseConfig.ensureActiveSession();
    final size = await file.length();
    if (size > maxImageBytes) {
      throw StateError('حجم الصورة يتجاوز الحد الأقصى (5 ميجابايت).');
    }
    final ext = _extFromMime(mimeType);
    final path =
        'avatars/${session.user.id}/avatar_${DateTime.now().millisecondsSinceEpoch}.$ext';

    await _client.storage.from(_storageBucket).upload(
          path,
          file,
          fileOptions: FileOptions(contentType: mimeType, upsert: true),
        );

    final publicUrl = _client.storage.from(_storageBucket).getPublicUrl(path);
    await _client
        .from('profiles')
        .update({'avatar_url': publicUrl})
        .eq('id', session.user.id);

    return publicUrl;
  }

  // ---------------- PRIVATE DETAILS ----------------
  // Strictly sends ONLY user_id, national_id, phone, updated_at to user_private_details
  // and syncs full_name strictly in profiles table.
  Future<UserPrivateDetailsModel?> fetchMyPrivateDetails() async {
    final session = await SupabaseConfig.ensureActiveSession();
    final row = await _client
        .from('user_private_details')
        .select('user_id, national_id, phone, updated_at')
        .eq('user_id', session.user.id)
        .maybeSingle();

    if (row == null) return null;
    return UserPrivateDetailsModel.fromJson(row);
  }

  Future<void> saveMyPrivateDetails({
    required String nationalId,
    required String phone,
    String? fullName,
  }) async {
    final session = await SupabaseConfig.ensureActiveSession();

    await _client.from('user_private_details').upsert(
      {
        'user_id': session.user.id,
        'national_id': nationalId.trim(),
        'phone': phone.trim(),
        'updated_at': DateTime.now().toUtc().toIso8601String(),
      },
      onConflict: 'user_id',
    );

    if (fullName != null && fullName.trim().isNotEmpty) {
      await _client
          .from('profiles')
          .update({'full_name': fullName.trim()})
          .eq('id', session.user.id);
    }
  }

  // ---------------- PROPERTIES ----------------

  Future<List<PropertyModel>> fetchApprovedProperties(
    PropertyFilterModel filters,
  ) async {
    var query = _client.from('properties').select(
          '''
          *,
          owner:profiles!properties_owner_id_fkey(id, full_name, role),
          broker:profiles!properties_broker_id_fkey(id, full_name, role),
          property_images(*)
          ''',
        ).eq('status', 'approved');

    if (filters.city.trim().isNotEmpty) {
      query = query.ilike('city', '%${filters.city.trim()}%');
    }
    if (filters.propertyType != null) {
      query = query.eq('property_type', filters.propertyType!.name);
    }
    if (filters.orientation != null && filters.orientation!.isNotEmpty) {
      query = query.eq('orientation', filters.orientation!);
    }
    if (filters.minPrice != null) {
      query = query.gte('price', filters.minPrice!);
    }
    if (filters.maxPrice != null) {
      query = query.lte('price', filters.maxPrice!);
    }
    if (filters.minRooms != null) {
      query = query.gte('rooms', filters.minRooms!);
    }

    final rows = await query.order('created_at', ascending: false);
    return (rows as List<dynamic>)
        .whereType<Map<String, dynamic>>()
        .map(PropertyModel.fromJson)
        .toList();
  }

  Future<List<PropertyModel>> fetchMyProperties() async {
    final session = await SupabaseConfig.ensureActiveSession();
    final rows = await _client
        .from('properties')
        .select('*, property_images(*)')
        .eq('owner_id', session.user.id)
        .order('created_at', ascending: false);

    return (rows as List<dynamic>)
        .whereType<Map<String, dynamic>>()
        .map(PropertyModel.fromJson)
        .toList();
  }

  /// Inserts property first with pending_review, uploads images to bucket
  /// property-images under `${userId}/${propertyId}/${timestamp}_${index}.${ext}`,
  /// and inserts rows into property_images using exact schema columns.
  Future<String> submitPropertyWithImages({
    required String title,
    required String description,
    required PropertyType propertyType,
    required double price,
    required PaymentTerms paymentTerms,
    required double areaSqm,
    required int rooms,
    required int bathrooms,
    required int floorNumber,
    required FinishingStatus finishingStatus,
    required String city,
    required String district,
    required String fullAddress,
    required String orientation,
    required List<PickedPropertyImage> images,
  }) async {
    final session = await SupabaseConfig.ensureActiveSession();
    final userId = session.user.id;

    for (final item in images) {
      final size = await item.file.length();
      if (size > maxImageBytes) {
        throw StateError('أحد الصور المختارة يتجاوز 5 ميجابايت.');
      }
      if (!{'image/jpeg', 'image/png', 'image/webp'}.contains(item.mimeType)) {
        throw StateError('صيغة الصورة غير مدعومة (JPG / PNG / WebP فقط).');
      }
    }

    final inserted = await _client
        .from('properties')
        .insert({
          'owner_id': userId,
          'title': title.trim(),
          'description': description.trim(),
          'property_type': propertyType.name,
          'price': price,
          'payment_terms': EnumMappers.paymentTermsToDb(paymentTerms),
          'area_sqm': areaSqm,
          'rooms': rooms,
          'bathrooms': bathrooms,
          'floor_number': floorNumber,
          'finishing_status': EnumMappers.finishingToDb(finishingStatus),
          'city': city.trim(),
          'district': district.trim(),
          'full_address': fullAddress.trim(),
          'orientation': orientation,
          'status': 'pending_review',
        })
        .select('id')
        .single();

    final propertyId = inserted['id'].toString();

    for (var i = 0; i < images.length; i++) {
      final img = images[i];
      final ext = _extFromMime(img.mimeType);
      final ts = DateTime.now().millisecondsSinceEpoch;
      final storagePath = '$userId/$propertyId/${ts}_$i.$ext';

      await _client.storage.from(_storageBucket).upload(
            storagePath,
            img.file,
            fileOptions: FileOptions(contentType: img.mimeType, upsert: false),
          );

      final imageUrl =
          _client.storage.from(_storageBucket).getPublicUrl(storagePath);

      await _client.from('property_images').insert({
        'property_id': propertyId,
        'image_url': imageUrl,
        'storage_path': storagePath,
        'has_phone_warning': img.hasPhoneWarning,
        'admin_verified_clean': false,
        'display_order': i,
      });
    }

    return propertyId;
  }

  // ---------------- CONVERSATIONS & MESSAGES ----------------

  Future<List<ConversationModel>> _hydrateConversations(
    List<Map<String, dynamic>> rows,
  ) async {
    if (rows.isEmpty) return [];

    final propIds = rows
        .map((r) => r['property_id']?.toString() ?? '')
        .where((id) => id.isNotEmpty)
        .toSet()
        .toList();

    final profileIds = rows
        .expand((r) => [
              r['buyer_id']?.toString() ?? '',
              (r['recipient_id'] ?? r['counterparty_id'])?.toString() ?? '',
            ])
        .where((id) => id.isNotEmpty)
        .toSet()
        .toList();

    final propMap = <String, String>{};
    if (propIds.isNotEmpty) {
      final propRows = await _client
          .from('properties')
          .select('id, title')
          .inFilter('id', propIds);
      for (final p in (propRows as List<dynamic>).whereType<Map<String, dynamic>>()) {
        propMap[p['id'].toString()] = (p['title'] ?? '').toString();
      }
    }

    final profMap = <String, String>{};
    if (profileIds.isNotEmpty) {
      final profRows = await _client
          .from('profiles')
          .select('id, full_name')
          .inFilter('id', profileIds);
      for (final p in (profRows as List<dynamic>).whereType<Map<String, dynamic>>()) {
        profMap[p['id'].toString()] = (p['full_name'] ?? '').toString();
      }
    }

    return rows.map((row) {
      final propId = row['property_id']?.toString() ?? '';
      final buyerId = row['buyer_id']?.toString() ?? '';
      final cpId = (row['recipient_id'] ?? row['counterparty_id'])?.toString() ?? '';
      return ConversationModel.fromJson(
        row,
        propertyTitle: propMap[propId],
        buyerName: profMap[buyerId],
        counterpartyName: profMap[cpId],
      );
    }).toList();
  }

  Future<List<ConversationModel>> fetchMyConversations() async {
    final session = await SupabaseConfig.ensureActiveSession();
    final uid = session.user.id;

    List<dynamic> data;
    try {
      data = await _client
          .from('conversations')
          .select()
          .or('buyer_id.eq.$uid,recipient_id.eq.$uid')
          .order('created_at', ascending: false);
    } on PostgrestException catch (e) {
      if (isMissingColumnError(e)) {
        data = await _client
            .from('conversations')
            .select()
            .or('buyer_id.eq.$uid,counterparty_id.eq.$uid')
            .order('created_at', ascending: false);
      } else if (isNoRowsError(e)) {
        return [];
      } else {
        rethrow;
      }
    }

    final rows = data.whereType<Map<String, dynamic>>().toList();
    return _hydrateConversations(rows);
  }

  Future<ConversationModel> startOrGetConversation({
    required String propertyId,
    required String counterpartyId,
    required String counterpartyType,
  }) async {
    final session = await SupabaseConfig.ensureActiveSession();
    final buyerId = session.user.id;
    if (buyerId == counterpartyId) {
      throw StateError('لا يمكنك بدء محادثة مع نفسك.');
    }

    var usesRecipientId = true;
    Map<String, dynamic>? existing;
    try {
      existing = await _client
          .from('conversations')
          .select()
          .eq('property_id', propertyId)
          .eq('buyer_id', buyerId)
          .eq('recipient_id', counterpartyId)
          .maybeSingle();
    } on PostgrestException catch (e) {
      if (isMissingColumnError(e)) {
        usesRecipientId = false;
        existing = await _client
            .from('conversations')
            .select()
            .eq('property_id', propertyId)
            .eq('buyer_id', buyerId)
            .eq('counterparty_id', counterpartyId)
            .maybeSingle();
      } else if (!isNoRowsError(e)) {
        rethrow;
      }
    }

    if (existing != null) {
      final list = await _hydrateConversations([existing]);
      return list.first;
    }

    final payload = usesRecipientId
        ? <String, dynamic>{
            'property_id': propertyId,
            'buyer_id': buyerId,
            'recipient_id': counterpartyId,
            'counterparty_type': counterpartyType,
          }
        : <String, dynamic>{
            'property_id': propertyId,
            'buyer_id': buyerId,
            'counterparty_id': counterpartyId,
            'counterparty_type': counterpartyType,
          };

    Map<String, dynamic> created;
    try {
      created = await _client
          .from('conversations')
          .insert(payload)
          .select()
          .single();
    } on PostgrestException catch (e) {
      if (isMissingColumnError(e)) {
        final minimal = usesRecipientId
            ? <String, dynamic>{
                'property_id': propertyId,
                'buyer_id': buyerId,
                'recipient_id': counterpartyId,
              }
            : <String, dynamic>{
                'property_id': propertyId,
                'buyer_id': buyerId,
                'counterparty_id': counterpartyId,
              };
        created = await _client
            .from('conversations')
            .insert(minimal)
            .select()
            .single();
      } else {
        rethrow;
      }
    }

    final list = await _hydrateConversations([created]);
    return list.first;
  }

  Future<List<ChatMessageModel>> fetchMessages(String conversationId) async {
    final rows = await _client
        .from('messages')
        .select()
        .eq('conversation_id', conversationId)
        .order('created_at', ascending: true);

    return (rows as List<dynamic>)
        .whereType<Map<String, dynamic>>()
        .map(ChatMessageModel.fromJson)
        .toList();
  }

  Future<SendMessageResult> sendMessage({
    required String conversationId,
    required String senderRole,
    required String body,
    required bool isArabic,
  }) async {
    final session = await SupabaseConfig.ensureActiveSession();
    final effectiveSenderId = session.user.id;
    final trimmed = body.trim();
    if (trimmed.isEmpty) {
      throw StateError('لا يمكن إرسال رسالة فارغة.');
    }

    final normalizedRole = EnumMappers.normalizeSenderRoleForDb(senderRole);

    if (normalizedRole != 'admin') {
      final check = AntiLeakInspector.inspect(trimmed, isArabic: isArabic);
      if (check.isFlagged) {
        return SendMessageResult.blocked(check.reasons);
      }
    }

    final candidates = <Map<String, dynamic>>[
      {
        'conversation_id': conversationId,
        'sender_id': effectiveSenderId,
        'sender_role': normalizedRole,
        'body': trimmed,
      },
      {
        'conversation_id': conversationId,
        'sender_id': effectiveSenderId,
        'sender_role': normalizedRole,
        'content': trimmed,
      },
      {
        'conversation_id': conversationId,
        'sender_id': effectiveSenderId,
        'body': trimmed,
      },
      {
        'conversation_id': conversationId,
        'sender_id': effectiveSenderId,
        'content': trimmed,
      },
    ];

    Object? lastError;
    for (final payload in candidates) {
      try {
        final row = await _client
            .from('messages')
            .insert(payload)
            .select()
            .maybeSingle();

        if (row != null) {
          return SendMessageResult.sent(ChatMessageModel.fromJson(row));
        }

        return SendMessageResult.sent(
          ChatMessageModel(
            id: 'local-${DateTime.now().millisecondsSinceEpoch}',
            conversationId: conversationId,
            senderId: effectiveSenderId,
            senderRole: normalizedRole,
            body: trimmed,
            isFlagged: false,
            isBlocked: false,
            createdAt: DateTime.now(),
          ),
        );
      } on PostgrestException catch (e) {
        lastError = e;
        if (!isMissingColumnError(e)) rethrow;
      }
    }

    throw lastError ?? StateError('تعذّر إرسال الرسالة لعدم تطابق أعمدة messages.');
  }

  // ---------------- UNREAD COUNTS (RLS-SAFE) ----------------

  Future<Map<String, DateTime>> loadLastSeenMap(String userId) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('$_lastSeenPrefix$userId');
    if (raw == null || raw.isEmpty) return {};
    try {
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      final result = <String, DateTime>{};
      decoded.forEach((key, val) {
        final dt = DateTime.tryParse(val?.toString() ?? '');
        if (dt != null) result[key] = dt;
      });
      return result;
    } catch (_) {
      return {};
    }
  }

  Future<void> saveLastSeenMap(
    String userId,
    Map<String, DateTime> map,
  ) async {
    final prefs = await SharedPreferences.getInstance();
    final encoded = <String, String>{};
    map.forEach((k, v) => encoded[k] = v.toUtc().toIso8601String());
    await prefs.setString('$_lastSeenPrefix$userId', jsonEncode(encoded));
  }

  Future<Map<String, int>> fetchUnreadCounts({
    required String userId,
    required List<String> conversationIds,
    required Map<String, DateTime> lastSeenMap,
  }) async {
    if (conversationIds.isEmpty) return {};
    final rows = await _client
        .from('messages')
        .select('conversation_id, sender_id, created_at')
        .inFilter('conversation_id', conversationIds)
        .neq('sender_id', userId);

    final counts = <String, int>{};
    for (final row in (rows as List<dynamic>).whereType<Map<String, dynamic>>()) {
      final convId = row['conversation_id']?.toString() ?? '';
      if (convId.isEmpty) continue;
      final msgTime = DateTime.tryParse(row['created_at']?.toString() ?? '');
      if (msgTime == null) continue;
      final seenTime = lastSeenMap[convId];
      if (seenTime == null || msgTime.isAfter(seenTime)) {
        counts[convId] = (counts[convId] ?? 0) + 1;
      }
    }
    return counts;
  }

  // ---------------- SUPPORT TICKETS ----------------

  Future<void> createSupportTicket({
    String? propertyId,
    required String subject,
    required String message,
  }) async {
    final session = await SupabaseConfig.ensureActiveSession();
    await _client.from('support_tickets').insert({
      'user_id': session.user.id,
      'property_id': propertyId,
      'subject': subject.trim(),
      'message': message.trim(),
    });
  }

  // ---------------- ADMIN OPERATIONS ----------------

  Future<List<PropertyModel>> fetchAllPropertiesAdmin() async {
    await SupabaseConfig.ensureActiveSession();
    final rows = await _client
        .from('properties')
        .select(
          '''
          *,
          owner:profiles!properties_owner_id_fkey(id, full_name, role),
          broker:profiles!properties_broker_id_fkey(id, full_name, role),
          property_images(*)
          ''',
        )
        .order('created_at', ascending: false);

    return (rows as List<dynamic>)
        .whereType<Map<String, dynamic>>()
        .map(PropertyModel.fromJson)
        .toList();
  }

  Future<UserPrivateDetailsModel?> fetchOwnerPrivateDetails(String ownerId) async {
    await SupabaseConfig.ensureActiveSession();
    final row = await _client
        .from('user_private_details')
        .select('user_id, national_id, phone, updated_at')
        .eq('user_id', ownerId)
        .maybeSingle();
    if (row == null) return null;
    return UserPrivateDetailsModel.fromJson(row);
  }

  Future<void> reviewProperty({
    required String propertyId,
    required PropertyStatus decision,
    String? rejectionReason,
    required bool imagesCheckedNoPhone,
  }) async {
    final session = await SupabaseConfig.ensureActiveSession();
    final statusStr = EnumMappers.propertyStatusToDb(decision);
    final reason = decision == PropertyStatus.rejected
        ? (rejectionReason?.trim().isEmpty ?? true ? null : rejectionReason!.trim())
        : null;

    final candidates = <Map<String, dynamic>>[
      {
        'status': statusStr,
        'rejection_reason': reason,
        'images_checked_no_phone': imagesCheckedNoPhone,
        'reviewed_by': session.user.id,
        'reviewed_at': DateTime.now().toUtc().toIso8601String(),
      },
      {
        'status': statusStr,
        'rejection_reason': reason,
      },
      {'status': statusStr},
    ];

    Object? lastError;
    for (final payload in candidates) {
      try {
        final updated = await _client
            .from('properties')
            .update(payload)
            .eq('id', propertyId)
            .select('id')
            .maybeSingle();

        if (updated == null) {
          throw StateError(
            'لم يتم تحديث حالة العقار (تحقق من صلاحيات الأدمن / سياسة RLS على properties).',
          );
        }
        return;
      } on PostgrestException catch (e) {
        lastError = e;
        if (!isMissingColumnError(e)) rethrow;
      }
    }
    throw lastError ?? StateError('تعذّر تحديث حالة العقار.');
  }

  Future<void> deleteProperty(String propertyId) async {
    await SupabaseConfig.ensureActiveSession();
    final deleted = await _client
        .from('properties')
        .delete()
        .eq('id', propertyId)
        .select('id')
        .maybeSingle();

    if (deleted == null) {
      throw StateError(
        'لم يتم حذف العقار (تحقق من صلاحيات الأدمن / سياسة DELETE على properties).',
      );
    }
  }

  Future<List<ConversationModel>> fetchAllConversationsAdmin() async {
    await SupabaseConfig.ensureActiveSession();
    final data = await _client
        .from('conversations')
        .select()
        .order('created_at', ascending: false);

    return _hydrateConversations(
      (data as List<dynamic>).whereType<Map<String, dynamic>>().toList(),
    );
  }

  /// Close / Pause / Resume / Reopen chat from Admin Dashboard.
  Future<ConversationModel> updateConversationStatus({
    required String conversationId,
    required ConversationStatus status,
  }) async {
    await SupabaseConfig.ensureActiveSession();
    final statusStr = EnumMappers.conversationStatusToDb(status);

    final row = await _client
        .from('conversations')
        .update({'status': statusStr})
        .eq('id', conversationId)
        .select()
        .maybeSingle();

    if (row == null) {
      throw StateError(
        'لم يتم تحديث حالة المحادثة (تحقق من صلاحيات الأدمن / سياسة UPDATE على conversations).',
      );
    }
    return ConversationModel.fromJson(row);
  }

  Future<void> setAdminJoined({
    required String conversationId,
    required bool joined,
  }) async {
    final session = await SupabaseConfig.ensureActiveSession();
    try {
      await _client
          .from('conversations')
          .update({
            'admin_joined': joined,
            'joined_admin_id': joined ? session.user.id : null,
          })
          .eq('id', conversationId);
    } on PostgrestException catch (e) {
      if (isMissingColumnError(e)) {
        await _client
            .from('conversations')
            .update({'admin_joined': joined})
            .eq('id', conversationId);
      } else {
        rethrow;
      }
    }
  }

  Future<List<NotificationModel>> fetchNotifications() async {
    await SupabaseConfig.ensureActiveSession();
    final rows = await _client
        .from('notifications')
        .select()
        .order('created_at', ascending: false)
        .limit(100);
    return (rows as List<dynamic>)
        .whereType<Map<String, dynamic>>()
        .map(NotificationModel.fromJson)
        .toList();
  }

  Future<void> markNotificationRead(String id) async {
    await SupabaseConfig.ensureActiveSession();
    await _client.from('notifications').update({'is_read': true}).eq('id', id);
  }

  Future<List<SupportTicketModel>> fetchSupportTickets() async {
    await SupabaseConfig.ensureActiveSession();
    final rows = await _client
        .from('support_tickets')
        .select(
          '''
          *,
          user:profiles!support_tickets_user_id_fkey(id, full_name),
          property:properties!support_tickets_property_id_fkey(id, title)
          ''',
        )
        .order('created_at', ascending: false);

    return (rows as List<dynamic>)
        .whereType<Map<String, dynamic>>()
        .map(SupportTicketModel.fromJson)
        .toList();
  }

  Future<void> updateSupportTicket({
    required String ticketId,
    required SupportTicketStatus status,
    String? adminNotes,
  }) async {
    await SupabaseConfig.ensureActiveSession();
    await _client
        .from('support_tickets')
        .update({
          'status': EnumMappers.ticketStatusToDb(status),
          'admin_notes':
              (adminNotes?.trim().isEmpty ?? true) ? null : adminNotes!.trim(),
        })
        .eq('id', ticketId);
  }

  // ---------------- REALTIME SUBSCRIPTIONS ----------------

  RealtimeChannel subscribeUserInbox({
    required String userId,
    required void Function(ChatMessageModel message) onMessageInsert,
    required void Function() onConversationChange,
  }) {
    return _client
        .channel('arkan-mobile-inbox-$userId')
        .onPostgresChanges(
          event: PostgresChangeEvent.insert,
          schema: 'public',
          table: 'messages',
          callback: (payload) {
            onMessageInsert(ChatMessageModel.fromJson(payload.newRecord));
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'conversations',
          callback: (_) => onConversationChange(),
        )
        .subscribe();
  }

  RealtimeChannel subscribeConversationMessages({
    required String conversationId,
    required void Function(ChatMessageModel message) onMessageInsert,
    required void Function(ConversationModel updated) onConversationUpdate,
  }) {
    return _client
        .channel('arkan-mobile-chat-$conversationId')
        .onPostgresChanges(
          event: PostgresChangeEvent.insert,
          schema: 'public',
          table: 'messages',
          filter: PostgresChangeFilter(
            type: PostgresChangeFilterType.eq,
            column: 'conversation_id',
            value: conversationId,
          ),
          callback: (payload) {
            onMessageInsert(ChatMessageModel.fromJson(payload.newRecord));
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.update,
          schema: 'public',
          table: 'conversations',
          filter: PostgresChangeFilter(
            type: PostgresChangeFilterType.eq,
            column: 'id',
            value: conversationId,
          ),
          callback: (payload) {
            onConversationUpdate(ConversationModel.fromJson(payload.newRecord));
          },
        )
        .subscribe();
  }

  String _extFromMime(String mime) {
    switch (mime) {
      case 'image/png':
        return 'png';
      case 'image/webp':
        return 'webp';
      default:
        return 'jpg';
    }
  }
}
