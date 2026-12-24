import 'package:equatable/equatable.dart';

enum UserRole { buyer, seller, broker, admin }

enum PropertyStatus { pendingReview, approved, rejected }

enum PropertyType {
  apartment,
  villa,
  duplex,
  studio,
  office,
  land,
  shop,
  chalet,
}

enum PaymentTerms { cash, installments, cashOrInstallments, mortgage }

enum FinishingStatus {
  coreShell,
  semiFinished,
  superLux,
  ultraLux,
  furnished,
}

enum ConversationStatus { active, paused, closedByAdmin }

enum SupportTicketStatus { open, inProgress, resolved, closed }

class EnumMappers {
  EnumMappers._();

  static const List<String> orientations = [
    'بحري',
    'قبلي',
    'شرقي',
    'غربي',
    'ناصية / متعدد',
    'بحري شرقي',
    'بحري غربي',
    'قبلي شرقي',
    'قبلي غربي',
  ];

  static UserRole parseRole(Object? raw) {
    switch (raw) {
      case 'admin':
        return UserRole.admin;
      case 'broker':
        return UserRole.broker;
      case 'seller':
        return UserRole.seller;
      default:
        return UserRole.buyer;
    }
  }

  static String roleToDb(UserRole role) => role.name;

  static String roleLabel(UserRole role, {required bool isArabic}) {
    switch (role) {
      case UserRole.buyer:
        return isArabic ? 'مشتري' : 'Buyer';
      case UserRole.seller:
        return isArabic ? 'عارض عقار / مالك' : 'Seller / Owner';
      case UserRole.broker:
        return isArabic ? 'سمسار / وسيط' : 'Broker';
      case UserRole.admin:
        return isArabic ? 'إدارة المنصة' : 'Admin';
    }
  }

  static PropertyStatus parsePropertyStatus(Object? raw) {
    switch (raw) {
      case 'approved':
        return PropertyStatus.approved;
      case 'rejected':
        return PropertyStatus.rejected;
      default:
        return PropertyStatus.pendingReview;
    }
  }

  static String propertyStatusToDb(PropertyStatus status) {
    switch (status) {
      case PropertyStatus.pendingReview:
        return 'pending_review';
      case PropertyStatus.approved:
        return 'approved';
      case PropertyStatus.rejected:
        return 'rejected';
    }
  }

  static String propertyStatusLabel(PropertyStatus s, {required bool isArabic}) {
    switch (s) {
      case PropertyStatus.pendingReview:
        return isArabic ? 'بانتظار المراجعة' : 'Pending Review';
      case PropertyStatus.approved:
        return isArabic ? 'معتمد ومنشور' : 'Approved';
      case PropertyStatus.rejected:
        return isArabic ? 'مرفوض' : 'Rejected';
    }
  }

  static PropertyType parsePropertyType(Object? raw) {
    return PropertyType.values.firstWhere(
      (e) => e.name == raw,
      orElse: () => PropertyType.apartment,
    );
  }

  static String propertyTypeLabel(PropertyType t, {required bool isArabic}) {
    switch (t) {
      case PropertyType.apartment:
        return isArabic ? 'شقة' : 'Apartment';
      case PropertyType.villa:
        return isArabic ? 'فيلا' : 'Villa';
      case PropertyType.duplex:
        return isArabic ? 'دوبلكس' : 'Duplex';
      case PropertyType.studio:
        return isArabic ? 'استوديو' : 'Studio';
      case PropertyType.office:
        return isArabic ? 'مكتب إداري' : 'Office';
      case PropertyType.land:
        return isArabic ? 'أرض' : 'Land';
      case PropertyType.shop:
        return isArabic ? 'محل تجاري' : 'Shop';
      case PropertyType.chalet:
        return isArabic ? 'شاليه' : 'Chalet';
    }
  }

  static PaymentTerms parsePaymentTerms(Object? raw) {
    switch (raw) {
      case 'installments':
        return PaymentTerms.installments;
      case 'cash_or_installments':
        return PaymentTerms.cashOrInstallments;
      case 'mortgage':
        return PaymentTerms.mortgage;
      default:
        return PaymentTerms.cash;
    }
  }

  static String paymentTermsToDb(PaymentTerms t) {
    switch (t) {
      case PaymentTerms.cash:
        return 'cash';
      case PaymentTerms.installments:
        return 'installments';
      case PaymentTerms.cashOrInstallments:
        return 'cash_or_installments';
      case PaymentTerms.mortgage:
        return 'mortgage';
    }
  }

  static String paymentTermsLabel(PaymentTerms t, {required bool isArabic}) {
    switch (t) {
      case PaymentTerms.cash:
        return isArabic ? 'كاش' : 'Cash';
      case PaymentTerms.installments:
        return isArabic ? 'تقسيط' : 'Installments';
      case PaymentTerms.cashOrInstallments:
        return isArabic ? 'كاش أو تقسيط' : 'Cash or Installments';
      case PaymentTerms.mortgage:
        return isArabic ? 'تمويل عقاري' : 'Mortgage';
    }
  }

  static FinishingStatus parseFinishing(Object? raw) {
    switch (raw) {
      case 'core_shell':
        return FinishingStatus.coreShell;
      case 'semi_finished':
        return FinishingStatus.semiFinished;
      case 'ultra_lux':
        return FinishingStatus.ultraLux;
      case 'furnished':
        return FinishingStatus.furnished;
      default:
        return FinishingStatus.superLux;
    }
  }

  static String finishingToDb(FinishingStatus f) {
    switch (f) {
      case FinishingStatus.coreShell:
        return 'core_shell';
      case FinishingStatus.semiFinished:
        return 'semi_finished';
      case FinishingStatus.superLux:
        return 'super_lux';
      case FinishingStatus.ultraLux:
        return 'ultra_lux';
      case FinishingStatus.furnished:
        return 'furnished';
    }
  }

  static String finishingLabel(FinishingStatus f, {required bool isArabic}) {
    switch (f) {
      case FinishingStatus.coreShell:
        return isArabic ? 'طوب أحمر' : 'Core & Shell';
      case FinishingStatus.semiFinished:
        return isArabic ? 'نصف تشطيب' : 'Semi-Finished';
      case FinishingStatus.superLux:
        return isArabic ? 'سوبر لوكس' : 'Super Lux';
      case FinishingStatus.ultraLux:
        return isArabic ? 'ألترا لوكس' : 'Ultra Lux';
      case FinishingStatus.furnished:
        return isArabic ? 'مفروش بالكامل' : 'Furnished';
    }
  }

  static ConversationStatus parseConversationStatus(Object? raw) {
    switch (raw) {
      case 'paused':
        return ConversationStatus.paused;
      case 'closed_by_admin':
      case 'closed':
        return ConversationStatus.closedByAdmin;
      default:
        return ConversationStatus.active;
    }
  }

  static String conversationStatusToDb(ConversationStatus s) {
    switch (s) {
      case ConversationStatus.active:
        return 'active';
      case ConversationStatus.paused:
        return 'paused';
      case ConversationStatus.closedByAdmin:
        return 'closed_by_admin';
    }
  }

  static String conversationStatusLabel(
    ConversationStatus s, {
    required bool isArabic,
  }) {
    switch (s) {
      case ConversationStatus.active:
        return isArabic ? 'نشطة ومراقبة' : 'Active';
      case ConversationStatus.paused:
        return isArabic ? 'متوقفة مؤقتاً' : 'Paused';
      case ConversationStatus.closedByAdmin:
        return isArabic ? 'مغلقة من الإدارة' : 'Closed';
    }
  }

  static SupportTicketStatus parseTicketStatus(Object? raw) {
    switch (raw) {
      case 'in_progress':
        return SupportTicketStatus.inProgress;
      case 'resolved':
        return SupportTicketStatus.resolved;
      case 'closed':
        return SupportTicketStatus.closed;
      default:
        return SupportTicketStatus.open;
    }
  }

  static String ticketStatusToDb(SupportTicketStatus s) {
    switch (s) {
      case SupportTicketStatus.open:
        return 'open';
      case SupportTicketStatus.inProgress:
        return 'in_progress';
      case SupportTicketStatus.resolved:
        return 'resolved';
      case SupportTicketStatus.closed:
        return 'closed';
    }
  }

  static String ticketStatusLabel(
    SupportTicketStatus s, {
    required bool isArabic,
  }) {
    switch (s) {
      case SupportTicketStatus.open:
        return isArabic ? 'مفتوحة' : 'Open';
      case SupportTicketStatus.inProgress:
        return isArabic ? 'قيد المتابعة' : 'In Progress';
      case SupportTicketStatus.resolved:
        return isArabic ? 'تم الحل' : 'Resolved';
      case SupportTicketStatus.closed:
        return isArabic ? 'مغلقة' : 'Closed';
    }
  }

  /// Safely maps sender role to match DB check constraints ('buyer','owner','broker','admin').
  static String normalizeSenderRoleForDb(String raw) {
    if (raw == 'seller') return 'owner';
    if (raw == 'buyer' || raw == 'owner' || raw == 'broker' || raw == 'admin') {
      return raw;
    }
    return 'buyer';
  }
}

class ProfileModel extends Equatable {
  const ProfileModel({
    required this.id,
    required this.fullName,
    this.email,
    this.avatarUrl,
    required this.role,
    required this.isBanned,
    this.banReason,
    required this.createdAt,
  });

  final String id;
  final String fullName;
  final String? email;
  final String? avatarUrl;
  final UserRole role;
  final bool isBanned;
  final String? banReason;
  final DateTime createdAt;

  bool get isAdmin => role == UserRole.admin && !isBanned;

  factory ProfileModel.fromJson(Map<String, dynamic> json) {
    return ProfileModel(
      id: (json['id'] ?? '').toString(),
      fullName: (json['full_name'] ?? '').toString(),
      email: json['email'] as String?,
      avatarUrl: json['avatar_url'] as String?,
      role: EnumMappers.parseRole(json['role']),
      isBanned: json['is_banned'] == true,
      banReason: json['ban_reason'] as String?,
      createdAt:
          DateTime.tryParse((json['created_at'] ?? '').toString()) ??
          DateTime.now(),
    );
  }

  ProfileModel copyWith({
    String? fullName,
    String? avatarUrl,
    UserRole? role,
    bool? isBanned,
    String? banReason,
  }) {
    return ProfileModel(
      id: id,
      fullName: fullName ?? this.fullName,
      email: email,
      avatarUrl: avatarUrl ?? this.avatarUrl,
      role: role ?? this.role,
      isBanned: isBanned ?? this.isBanned,
      banReason: banReason ?? this.banReason,
      createdAt: createdAt,
    );
  }

  @override
  List<Object?> get props => [id, fullName, email, avatarUrl, role, isBanned];
}

class UserPrivateDetailsModel extends Equatable {
  const UserPrivateDetailsModel({
    required this.userId,
    required this.nationalId,
    required this.phone,
    this.updatedAt,
  });

  final String userId;
  final String nationalId;
  final String phone;
  final DateTime? updatedAt;

  factory UserPrivateDetailsModel.fromJson(Map<String, dynamic> json) {
    return UserPrivateDetailsModel(
      userId: (json['user_id'] ?? '').toString(),
      nationalId: (json['national_id'] ?? '').toString(),
      phone: (json['phone'] ?? '').toString(),
      updatedAt: DateTime.tryParse((json['updated_at'] ?? '').toString()),
    );
  }

  @override
  List<Object?> get props => [userId, nationalId, phone, updatedAt];
}

class PropertyImageModel extends Equatable {
  const PropertyImageModel({
    required this.id,
    required this.propertyId,
    required this.storagePath,
    required this.imageUrl,
    required this.displayOrder,
    required this.hasPhoneWarning,
    required this.adminVerifiedClean,
  });

  final String id;
  final String propertyId;
  final String storagePath;
  final String imageUrl;
  final int displayOrder;
  final bool hasPhoneWarning;
  final bool adminVerifiedClean;

  factory PropertyImageModel.fromJson(Map<String, dynamic> json) {
    final path = (json['storage_path'] ?? json['path'] ?? '').toString();
    final url = (json['image_url'] ?? json['public_url'] ?? json['url'] ?? '')
        .toString();
    return PropertyImageModel(
      id: (json['id'] ?? path).toString(),
      propertyId: (json['property_id'] ?? '').toString(),
      storagePath: path,
      imageUrl: url,
      displayOrder: (json['display_order'] as num?)?.toInt() ??
          (json['sort_order'] as num?)?.toInt() ??
          0,
      hasPhoneWarning:
          json['has_phone_warning'] == true ||
          json['is_flagged_for_review'] == true,
      adminVerifiedClean: json['admin_verified_clean'] == true,
    );
  }

  @override
  List<Object?> get props => [
        id,
        propertyId,
        storagePath,
        imageUrl,
        displayOrder,
        hasPhoneWarning,
      ];
}

class PropertyModel extends Equatable {
  const PropertyModel({
    required this.id,
    required this.ownerId,
    this.brokerId,
    required this.title,
    this.description,
    required this.propertyType,
    required this.price,
    required this.paymentTerms,
    required this.areaSqm,
    required this.rooms,
    required this.bathrooms,
    required this.floorNumber,
    required this.finishingStatus,
    required this.city,
    required this.district,
    required this.fullAddress,
    required this.orientation,
    required this.status,
    this.rejectionReason,
    required this.images,
    this.ownerName,
    this.brokerName,
    required this.createdAt,
  });

  final String id;
  final String ownerId;
  final String? brokerId;
  final String title;
  final String? description;
  final PropertyType propertyType;
  final double price;
  final PaymentTerms paymentTerms;
  final double areaSqm;
  final int rooms;
  final int bathrooms;
  final int floorNumber;
  final FinishingStatus finishingStatus;
  final String city;
  final String district;
  final String fullAddress;
  final String orientation;
  final PropertyStatus status;
  final String? rejectionReason;
  final List<PropertyImageModel> images;
  final String? ownerName;
  final String? brokerName;
  final DateTime createdAt;

  String? get coverUrl => images.isNotEmpty ? images.first.imageUrl : null;

  factory PropertyModel.fromJson(Map<String, dynamic> json) {
    final rawImages = (json['property_images'] as List<dynamic>?) ?? [];
    final imgs = rawImages
        .whereType<Map<String, dynamic>>()
        .map(PropertyImageModel.fromJson)
        .toList()
      ..sort((a, b) => a.displayOrder.compareTo(b.displayOrder));

    final ownerMap = json['owner'] as Map<String, dynamic>?;
    final brokerMap = json['broker'] as Map<String, dynamic>?;

    return PropertyModel(
      id: (json['id'] ?? '').toString(),
      ownerId: (json['owner_id'] ?? '').toString(),
      brokerId: json['broker_id'] as String?,
      title: (json['title'] ?? '').toString(),
      description: json['description'] as String?,
      propertyType: EnumMappers.parsePropertyType(json['property_type']),
      price: (json['price'] as num?)?.toDouble() ?? 0,
      paymentTerms: EnumMappers.parsePaymentTerms(json['payment_terms']),
      areaSqm: (json['area_sqm'] as num?)?.toDouble() ?? 0,
      rooms: (json['rooms'] as num?)?.toInt() ?? 0,
      bathrooms: (json['bathrooms'] as num?)?.toInt() ?? 0,
      floorNumber: (json['floor_number'] as num?)?.toInt() ?? 0,
      finishingStatus: EnumMappers.parseFinishing(json['finishing_status']),
      city: (json['city'] ?? '').toString(),
      district: (json['district'] ?? '').toString(),
      fullAddress: (json['full_address'] ?? '').toString(),
      orientation: (json['orientation'] ?? 'بحري').toString(),
      status: EnumMappers.parsePropertyStatus(json['status']),
      rejectionReason: json['rejection_reason'] as String?,
      images: imgs,
      ownerName: ownerMap?['full_name'] as String?,
      brokerName: brokerMap?['full_name'] as String?,
      createdAt:
          DateTime.tryParse((json['created_at'] ?? '').toString()) ??
          DateTime.now(),
    );
  }

  @override
  List<Object?> get props => [id, status, title, price, images];
}

class PropertyFilterModel extends Equatable {
  const PropertyFilterModel({
    this.city = '',
    this.propertyType,
    this.orientation,
    this.minPrice,
    this.maxPrice,
    this.minRooms,
  });

  final String city;
  final PropertyType? propertyType;
  final String? orientation;
  final double? minPrice;
  final double? maxPrice;
  final int? minRooms;

  bool get hasFilters =>
      city.trim().isNotEmpty ||
      propertyType != null ||
      (orientation != null && orientation!.isNotEmpty) ||
      minPrice != null ||
      maxPrice != null ||
      minRooms != null;

  PropertyFilterModel copyWith({
    String? city,
    PropertyType? propertyType,
    bool clearType = false,
    String? orientation,
    bool clearOrientation = false,
    double? minPrice,
    bool clearMinPrice = false,
    double? maxPrice,
    bool clearMaxPrice = false,
    int? minRooms,
    bool clearMinRooms = false,
  }) {
    return PropertyFilterModel(
      city: city ?? this.city,
      propertyType: clearType ? null : (propertyType ?? this.propertyType),
      orientation:
          clearOrientation ? null : (orientation ?? this.orientation),
      minPrice: clearMinPrice ? null : (minPrice ?? this.minPrice),
      maxPrice: clearMaxPrice ? null : (maxPrice ?? this.maxPrice),
      minRooms: clearMinRooms ? null : (minRooms ?? this.minRooms),
    );
  }

  @override
  List<Object?> get props =>
      [city, propertyType, orientation, minPrice, maxPrice, minRooms];
}

class ConversationModel extends Equatable {
  const ConversationModel({
    required this.id,
    required this.propertyId,
    required this.buyerId,
    required this.counterpartyId,
    required this.counterpartyType,
    required this.status,
    required this.adminJoined,
    required this.hasViolation,
    required this.lastMessageAt,
    required this.createdAt,
    this.propertyTitle,
    this.buyerName,
    this.counterpartyName,
  });

  final String id;
  final String propertyId;
  final String buyerId;
  final String counterpartyId;
  final String counterpartyType; // 'owner' | 'broker'
  final ConversationStatus status;
  final bool adminJoined;
  final bool hasViolation;
  final DateTime lastMessageAt;
  final DateTime createdAt;
  final String? propertyTitle;
  final String? buyerName;
  final String? counterpartyName;

  factory ConversationModel.fromJson(
    Map<String, dynamic> json, {
    String? propertyTitle,
    String? buyerName,
    String? counterpartyName,
  }) {
    final recipient = (json['recipient_id'] ?? json['counterparty_id'] ?? '')
        .toString();
    final rawType =
        (json['counterparty_type'] ?? json['recipient_role'] ?? 'owner')
            .toString();
    final ts =
        json['last_message_at'] ?? json['updated_at'] ?? json['created_at'];

    return ConversationModel(
      id: (json['id'] ?? '').toString(),
      propertyId: (json['property_id'] ?? '').toString(),
      buyerId: (json['buyer_id'] ?? '').toString(),
      counterpartyId: recipient,
      counterpartyType: rawType == 'broker' ? 'broker' : 'owner',
      status: EnumMappers.parseConversationStatus(json['status']),
      adminJoined: json['admin_joined'] == true,
      hasViolation: json['has_violation'] == true,
      lastMessageAt: DateTime.tryParse(ts?.toString() ?? '') ?? DateTime.now(),
      createdAt:
          DateTime.tryParse((json['created_at'] ?? '').toString()) ??
          DateTime.now(),
      propertyTitle: propertyTitle,
      buyerName: buyerName,
      counterpartyName: counterpartyName,
    );
  }

  ConversationModel copyWith({
    ConversationStatus? status,
    bool? adminJoined,
    bool? hasViolation,
    DateTime? lastMessageAt,
  }) {
    return ConversationModel(
      id: id,
      propertyId: propertyId,
      buyerId: buyerId,
      counterpartyId: counterpartyId,
      counterpartyType: counterpartyType,
      status: status ?? this.status,
      adminJoined: adminJoined ?? this.adminJoined,
      hasViolation: hasViolation ?? this.hasViolation,
      lastMessageAt: lastMessageAt ?? this.lastMessageAt,
      createdAt: createdAt,
      propertyTitle: propertyTitle,
      buyerName: buyerName,
      counterpartyName: counterpartyName,
    );
  }

  @override
  List<Object?> get props =>
      [id, status, adminJoined, hasViolation, lastMessageAt];
}

class ChatMessageModel extends Equatable {
  const ChatMessageModel({
    required this.id,
    required this.conversationId,
    required this.senderId,
    required this.senderRole,
    required this.body,
    required this.isFlagged,
    required this.isBlocked,
    this.flagReason,
    required this.createdAt,
  });

  final String id;
  final String conversationId;
  final String senderId;
  final String senderRole;
  final String body;
  final bool isFlagged;
  final bool isBlocked;
  final String? flagReason;
  final DateTime createdAt;

  factory ChatMessageModel.fromJson(Map<String, dynamic> json) {
    final text =
        (json['body'] ?? json['content'] ?? json['message'] ?? '').toString();
    return ChatMessageModel(
      id: (json['id'] ?? '').toString(),
      conversationId: (json['conversation_id'] ?? '').toString(),
      senderId: (json['sender_id'] ?? '').toString(),
      senderRole: (json['sender_role'] ?? 'buyer').toString(),
      body: text,
      isFlagged: json['is_flagged'] == true,
      isBlocked: json['is_blocked'] == true,
      flagReason: json['flag_reason'] as String?,
      createdAt:
          DateTime.tryParse((json['created_at'] ?? '').toString()) ??
          DateTime.now(),
    );
  }

  @override
  List<Object?> get props => [id, conversationId, senderId, body, createdAt];
}

class NotificationModel extends Equatable {
  const NotificationModel({
    required this.id,
    required this.type,
    required this.title,
    required this.message,
    required this.isRead,
    required this.createdAt,
  });

  final String id;
  final String type;
  final String title;
  final String message;
  final bool isRead;
  final DateTime createdAt;

  factory NotificationModel.fromJson(Map<String, dynamic> json) {
    return NotificationModel(
      id: (json['id'] ?? '').toString(),
      type: (json['type'] ?? 'system').toString(),
      title: (json['title'] ?? '').toString(),
      message: (json['message'] ?? '').toString(),
      isRead: json['is_read'] == true,
      createdAt:
          DateTime.tryParse((json['created_at'] ?? '').toString()) ??
          DateTime.now(),
    );
  }

  NotificationModel copyWith({bool? isRead}) => NotificationModel(
        id: id,
        type: type,
        title: title,
        message: message,
        isRead: isRead ?? this.isRead,
        createdAt: createdAt,
      );

  @override
  List<Object?> get props => [id, isRead, title];
}

class SupportTicketModel extends Equatable {
  const SupportTicketModel({
    required this.id,
    required this.userId,
    this.propertyId,
    required this.subject,
    required this.message,
    required this.status,
    this.adminNotes,
    this.userName,
    this.propertyTitle,
    required this.createdAt,
  });

  final String id;
  final String userId;
  final String? propertyId;
  final String subject;
  final String message;
  final SupportTicketStatus status;
  final String? adminNotes;
  final String? userName;
  final String? propertyTitle;
  final DateTime createdAt;

  factory SupportTicketModel.fromJson(Map<String, dynamic> json) {
    final userMap = json['user'] as Map<String, dynamic>?;
    final propMap = json['property'] as Map<String, dynamic>?;
    return SupportTicketModel(
      id: (json['id'] ?? '').toString(),
      userId: (json['user_id'] ?? '').toString(),
      propertyId: json['property_id'] as String?,
      subject: (json['subject'] ?? '').toString(),
      message: (json['message'] ?? '').toString(),
      status: EnumMappers.parseTicketStatus(json['status']),
      adminNotes: json['admin_notes'] as String?,
      userName: userMap?['full_name'] as String?,
      propertyTitle: propMap?['title'] as String?,
      createdAt:
          DateTime.tryParse((json['created_at'] ?? '').toString()) ??
          DateTime.now(),
    );
  }

  @override
  List<Object?> get props => [id, status, adminNotes];
}
