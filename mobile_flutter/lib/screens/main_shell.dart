import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../core/localization/app_localizations.dart';
import '../cubits/auth_cubit.dart';
import '../cubits/inbox_cubit.dart';
import '../models/models.dart';
import '../theme/app_theme.dart';
import 'admin/admin_dashboard_screen.dart';
import 'auth/auth_screen.dart';
import 'chat/my_chats_screen.dart';
import 'explore/explore_screen.dart';
import 'profile/profile_screen.dart';
import 'seller/add_property_screen.dart';
import 'widgets/common_widgets.dart';

/// Role-aware root router:
/// - Guest: Explore + Sign In modal (zero Admin UI anywhere).
/// - Regular user (buyer/seller/broker): Bottom nav with live unread red dot on Chats (zero Admin UI).
/// - Admin (role == 'admin' && !isBanned): Routed directly to AdminDashboardScreen.
class MainShell extends StatelessWidget {
  const MainShell({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<AuthCubit, AuthStatusState>(
      listener: (context, state) {
        if (state is AuthAuthenticated && !state.profile.isAdmin) {
          context.read<InboxCubit>().startForUser(state.profile.id);
        } else {
          context.read<InboxCubit>().stop();
        }
      },
      builder: (context, state) {
        if (state is AuthInitial || state is AuthLoading) {
          return const _SplashScreen();
        }

        if (state is AuthError) {
          final s = AppStrings.of(context);
          return Scaffold(
            body: Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const ArkanBrandMark(size: 56),
                    const SizedBox(height: 16),
                    ErrorBanner(
                      message: state.message,
                      onRetry: () => context.read<AuthCubit>().refreshProfile(),
                    ),
                    const SizedBox(height: 8),
                    TextButton(
                      onPressed: () => context.read<AuthCubit>().signOut(),
                      child: Text(s.signOut),
                    ),
                  ],
                ),
              ),
            ),
          );
        }

        if (state is AuthAuthenticated) {
          if (state.profile.isAdmin) {
            return AdminDashboardScreen(currentUser: state.profile);
          }
          return _UserNavigationShell(currentUser: state.profile);
        }

        return _GuestExploreShell();
      },
    );
  }
}

class _SplashScreen extends StatelessWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const ArkanBrandMark(size: 68),
            const SizedBox(height: 16),
            Text(
              s.brandFull,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 18),
            const SizedBox(
              width: 24,
              height: 24,
              child: CircularProgressIndicator(
                strokeWidth: 2.5,
                color: AppTheme.teal500,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _GuestExploreShell extends StatefulWidget {
  @override
  State<_GuestExploreShell> createState() => _GuestExploreShellState();
}

class _GuestExploreShellState extends State<_GuestExploreShell> {
  int _tab = 0;

  void _openAuth() {
    setState(() => _tab = 1);
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);

    return Scaffold(
      body: IndexedStack(
        index: _tab,
        children: [
          ExploreScreen(
            currentUser: null,
            onRequestSignIn: _openAuth,
          ),
          AuthScreen(
            onSuccessClose: () => setState(() => _tab = 0),
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.explore_outlined),
            selectedIcon: const Icon(Icons.explore_rounded),
            label: s.navExplore,
          ),
          NavigationDestination(
            icon: const Icon(Icons.login_rounded),
            selectedIcon: const Icon(Icons.person_rounded),
            label: s.signIn,
          ),
        ],
      ),
    );
  }
}

class _UserNavigationShell extends StatefulWidget {
  const _UserNavigationShell({required this.currentUser});

  final ProfileModel currentUser;

  @override
  State<_UserNavigationShell> createState() => _UserNavigationShellState();
}

class _UserNavigationShellState extends State<_UserNavigationShell> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);

    return Scaffold(
      body: IndexedStack(
        index: _tab,
        children: [
          ExploreScreen(
            currentUser: widget.currentUser,
            onRequestSignIn: () {},
          ),
          AddPropertyScreen(
            currentUser: widget.currentUser,
            onSubmitted: () => setState(() => _tab = 3),
          ),
          MyChatsScreen(currentUser: widget.currentUser),
          ProfileScreen(currentUser: widget.currentUser),
        ],
      ),
      bottomNavigationBar: BlocBuilder<InboxCubit, InboxState>(
        builder: (context, inbox) {
          final unread = inbox.totalUnread;
          return NavigationBar(
            selectedIndex: _tab,
            onDestinationSelected: (i) => setState(() => _tab = i),
            destinations: [
              NavigationDestination(
                icon: const Icon(Icons.explore_outlined),
                selectedIcon: const Icon(Icons.explore_rounded),
                label: s.navExplore,
              ),
              NavigationDestination(
                icon: const Icon(Icons.add_home_outlined),
                selectedIcon: const Icon(Icons.add_home_rounded),
                label: s.navAddProperty,
              ),
              NavigationDestination(
                icon: _ChatsNavIcon(
                  selected: false,
                  unreadCount: unread,
                ),
                selectedIcon: _ChatsNavIcon(
                  selected: true,
                  unreadCount: unread,
                ),
                label: s.navChats,
              ),
              NavigationDestination(
                icon: const Icon(Icons.person_outline_rounded),
                selectedIcon: const Icon(Icons.person_rounded),
                label: s.navProfile,
              ),
            ],
          );
        },
      ),
    );
  }
}

class _ChatsNavIcon extends StatelessWidget {
  const _ChatsNavIcon({
    required this.selected,
    required this.unreadCount,
  });

  final bool selected;
  final int unreadCount;

  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        Icon(
          selected
              ? Icons.chat_bubble_rounded
              : Icons.chat_bubble_outline_rounded,
        ),
        if (unreadCount > 0)
          PositionedDirectional(
            top: -5,
            end: -9,
            child: UnreadBadge(count: unreadCount, compact: true),
          ),
      ],
    );
  }
}
