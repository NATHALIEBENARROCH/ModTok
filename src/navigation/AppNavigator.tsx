import React, { useEffect, useRef } from "react";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import * as Linking from "expo-linking";
import { Alert, Platform } from "react-native";
import { useShareIntentContext } from "expo-share-intent";
import * as Notifications from "expo-notifications";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createStackNavigator } from "@react-navigation/stack";

import CustomTabBar from "../components/CustomTabBar";

// Screens
import HomeScreen from "../screens/HomeScreen";
import StyleScreen from "../screens/StyleScreen";
import ShareScreen from "../screens/ShareScreen";
import AddItemScreen from "../screens/AddItemScreen";
import SaveScreen from "../screens/SaveScreen";
import SellScreen from "../screens/SellScreen";
import SellItemPickerScreen from "../screens/SellItemPickerScreen";
import SellOutfitScreen from "../screens/SellOutfitScreen";
import SellerShippingScreen from "../screens/SellerShippingScreen";
import ProfileScreen from "../screens/ProfileScreen";
import ClosetBrowseScreen from "../screens/ClosetBrowseScreen";
import ItemDetailScreen from "../screens/ItemDetailScreen";
import OutfitDetailScreen from "../screens/OutfitDetailScreen";
import SettingsScreen from "../screens/SettingsScreen";
import ReportProblemScreen from "../screens/ReportProblemScreen";
import EditProfileScreen from "../screens/EditProfileScreen";
import MarketplaceScreen from "../screens/MarketplaceScreen";
import ProductDetailScreen from "../screens/ProductDetailScreen";
import CheckoutScreen from "../screens/CheckoutScreen";
import OrdersScreen from "../screens/OrdersScreen";
import PurchasesScreen from "../screens/PurchasesScreen";
import CreateAccountScreen from "../screens/CreateAccountScreen";
import NewPostScreen from "../screens/NewPostScreen";
import InstagramShareScreen from "../screens/InstagramShareScreen";
import UserProfileScreen from "../screens/UserProfileScreen";
import PostDetailScreen from "../screens/PostDetailScreen";
import FindPeopleScreen from "../screens/FindPeopleScreen";
import FollowListScreen from "../screens/FollowListScreen";
import CommentsScreen from "../screens/CommentsScreen";
import GuessWhoScreen from "../screens/GuessWhoScreen";
import DailyLookEditorScreen from "../screens/DailyLookEditorScreen";
import ActivityScreen from "../screens/ActivityScreen";
import StudioScreen from "../screens/StudioScreen";
import ClientClosetScreen from "../screens/ClientClosetScreen";
import ClientBulkAddScreen from "../screens/ClientBulkAddScreen";
import StylistPricesScreen from "../screens/StylistPricesScreen";
import BrandListScreen from "../screens/BrandListScreen";
import AccountTypeScreen from "../screens/AccountTypeScreen";
import MyStylistsScreen from "../screens/MyStylistsScreen";
import AcceptInviteScreen from "../screens/AcceptInviteScreen";
import LiveShowsScreen from "../screens/LiveShowsScreen";
import LiveShowScreen from "../screens/LiveShowScreen";
import GoLiveScreen from "../screens/GoLiveScreen";
import BidderSetupScreen from "../screens/BidderSetupScreen";
import { usePortal } from "../context/PortalContext";
import { inviteCodeFromUrl, profileIdFromUrl, setLinksReady, shouldOpenStartLink, takePendingLink } from "../lib/proClients";
import { useAccount } from "../context/AccountContext";
import { useSocial } from "../context/SocialContext";
import { registerPushIfAllowed } from "../lib/pushNotifications";
import { openActivity } from "./openActivity";
import { withAccount } from "../components/AccountRequired";
import { t } from '../i18n';

// Guests can use the whole wardrobe (add clothes, sort, style, save outfits) and browse the
// marketplace. These screens need a real account, so guests are asked to create one first.
const SellTab = withAccount(SellScreen, {
  icon: "pricetag-outline",
  title: t('Sell from your closet'),
  message: t('Create a free account to list your clothes and get paid when they sell.'),
});
const SOCIAL_GATE = {
  icon: "people-outline",
  title: t('Share your looks'),
  message: t('Create a free account to follow people, post your outfits and see what the ModTok community is wearing.'),
};
const ShareTab = withAccount(ShareScreen, SOCIAL_GATE);
const NewPostGated = withAccount(NewPostScreen, SOCIAL_GATE);
const UserProfileGated = withAccount(UserProfileScreen, SOCIAL_GATE);
const PostDetailGated = withAccount(PostDetailScreen, SOCIAL_GATE);
const FindPeopleGated = withAccount(FindPeopleScreen, SOCIAL_GATE);
const FollowListGated = withAccount(FollowListScreen, SOCIAL_GATE);
const CommentsGated = withAccount(CommentsScreen, SOCIAL_GATE);
const GuessWhoGated = withAccount(GuessWhoScreen, SOCIAL_GATE);
const ActivityGated = withAccount(ActivityScreen, SOCIAL_GATE);
const SellItemPickerGated = withAccount(SellItemPickerScreen, {
  icon: "pricetag-outline",
  title: t('Sell from your closet'),
  message: t('Create a free account to list your clothes and get paid when they sell.'),
});
const SellOutfitGated = withAccount(SellOutfitScreen, {
  icon: "pricetag-outline",
  title: t('Sell a whole outfit'),
  message: t('Create a free account to list your looks and get paid when they sell.'),
});
const SellerShippingGated = withAccount(SellerShippingScreen, {
  icon: "cube-outline",
  title: t('Shipping & bundles'),
  message: t('Create a free account to set your ship-from address and bundle discounts.'),
});
const CheckoutGated = withAccount(CheckoutScreen, {
  icon: "bag-handle-outline",
  title: t('Almost yours'),
  message: t('Create a free account to buy, so we can send you your order and its tracking.'),
});
const OrdersGated = withAccount(OrdersScreen, {
  icon: "cube-outline",
  title: t('Your orders'),
  message: t('Create a free account to buy and sell. Your purchases and sales will show up here.'),
});
const PurchasesGated = withAccount(PurchasesScreen, {
  icon: "mail-outline",
  title: t('Add my purchases'),
  message: t('Create a free account and the clothes you buy go into your closet by themselves.'),
});
const EditProfileGated = withAccount(EditProfileScreen, {
  icon: "person-outline",
  title: t('Your profile'),
  message: t('Create a free account to choose your name and set up your profile.'),
});

const STYLIST_GATE = {
  icon: "people-outline",
  title: t('Work with a stylist'),
  message: t('Create a free account so a stylist can set up and style your closet.'),
};
const AccountTypeGated = withAccount(AccountTypeScreen, {
  icon: "star-outline",
  title: t('Stylists, influencers and brands'),
  message: t('Create a free account to open your stylist, influencer or brand studio.'),
});
const MyStylistsGated = withAccount(MyStylistsScreen, STYLIST_GATE);
// Anyone can watch ModTok Live; going live and bidding need a real account.
const GoLiveGated = withAccount(GoLiveScreen, {
  icon: "videocam-outline",
  title: t('Go live from your closet'),
  message: t('Create a free account to sell and auction your pieces live.'),
});
const BidderSetupGated = withAccount(BidderSetupScreen, {
  icon: "hammer-outline",
  title: t('Bid live'),
  message: t('Create a free account to bid. Winners get their pieces shipped with tracking.'),
});
const AcceptInviteGated = withAccount(AcceptInviteScreen, STYLIST_GATE);

/** The first tab is your closet, or your studio when a stylist/influencer/brand switches to it. */
function HomeOrStudio() {
  const { portal } = usePortal();
  return portal === "pro" ? <StudioScreen /> : <HomeScreen />;
}

const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tab.Screen name="Home" component={HomeOrStudio} />
      <Tab.Screen name="Style" component={StyleScreen} />
      <Tab.Screen name="Save" component={SaveScreen} />
      <Tab.Screen name="Add" component={AddItemScreen} />
      <Tab.Screen name="Share" component={ShareTab} />
      <Tab.Screen name="Sell" component={SellTab} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

const navigationRef = createNavigationContainerRef<any>();

/** Saves this phone for alerts (if allowed) and opens the right screen when an alert is tapped. */
function usePushNotifications() {
  const { isGuest } = useAccount();
  const social = useSocial();
  const socialRef = useRef(social);
  socialRef.current = social;

  useEffect(() => {
    if (Platform.OS === "web" || isGuest) return;
    void registerPushIfAllowed();

    const handle = (response: Notifications.NotificationResponse | null) => {
      const data = (response?.notification.request.content.data ?? {}) as Record<string, any>;
      if (!response || !navigationRef.isReady()) return;
      void socialRef.current.refreshUnread();
      void openActivity(navigationRef, socialRef.current, data);
    };
    // The alert that opened the app, if any (wait a moment for the screens to be ready).
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) setTimeout(() => handle(response), 600);
    });
    const tapped = Notifications.addNotificationResponseReceivedListener(handle);
    const received = Notifications.addNotificationReceivedListener(() => {
      void socialRef.current.refreshUnread();
    });
    return () => {
      tapped.remove();
      received.remove();
    };
  }, [isGuest]);
}

/** Opens a stylist's invite link (modtokapp.com/invite/CODE or modtok://invite/CODE) or a pro's page (modtokapp.com/u/ID). */
function useInviteLinks() {
  useEffect(() => {
    const open = (url: string | null) => {
      const code = inviteCodeFromUrl(url);
      const profileId = profileIdFromUrl(url);
      if (!code && !profileId) return;
      const go = () => {
        if (navigationRef.isReady()) {
          if (code) navigationRef.navigate("AcceptInvite", { code });
          else navigationRef.navigate("UserProfile", { userId: profileId });
        }
        else setTimeout(go, 300);
      };
      go();
    };
    // A link tapped before sign-in was saved by App.tsx; open it now.
    const pending = takePendingLink();
    if (pending) open(pending);
    else Linking.getInitialURL().then((url) => { if (url && shouldOpenStartLink()) open(url); });
    setLinksReady(true);
    const sub = Linking.addEventListener("url", ({ url }) => open(url));
    return () => {
      setLinksReady(false);
      sub.remove();
    };
  }, []);
}

/**
 * "Share to ModTok" from another app's share sheet. A photo (from Photos, a screenshot, or
 * one saved from Instagram) opens Add with it, ready to become a closet piece. Instagram
 * only shares a link for posts, not the photo, so a link gets a short how-to instead.
 */
function useSharedToModTok() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  useEffect(() => {
    if (!hasShareIntent) return;
    const photo = shareIntent.files?.find((file) => file.mimeType?.startsWith("image/"))?.path ?? null;
    const link = shareIntent.webUrl ?? null;
    resetShareIntent();
    const go = () => {
      if (!navigationRef.isReady()) {
        setTimeout(go, 300);
        return;
      }
      if (photo) {
        navigationRef.navigate("Main", { screen: "Add", params: { sharedPhoto: photo, sharedAt: Date.now() } });
      } else if (link && inviteCodeFromUrl(link)) {
        navigationRef.navigate("AcceptInvite", { code: inviteCodeFromUrl(link) });
      } else if (link && profileIdFromUrl(link)) {
        navigationRef.navigate("UserProfile", { userId: profileIdFromUrl(link) });
      } else if (link || shareIntent.text) {
        Alert.alert(
          t("Add this look to ModTok"),
          t("Instagram shares a link to the post, not the photo. To add it: in Instagram, take a screenshot of the photo, then open Photos, tap Share and choose Add to ModTok."),
        );
      } else {
        Alert.alert(t("Could not open what you shared"), t("Please try sharing a photo."));
      }
    };
    go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasShareIntent]);
}

export default function AppNavigator() {
  usePushNotifications();
  useInviteLinks();
  useSharedToModTok();
  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          cardStyle: { backgroundColor: "#F5F0EB" },
        }}
      >
        <Stack.Screen name="Main" component={MainTabs} />
        <Stack.Screen name="ClosetBrowse" component={ClosetBrowseScreen} />
        <Stack.Screen name="ItemDetail" component={ItemDetailScreen} />
        <Stack.Screen name="OutfitDetail" component={OutfitDetailScreen} />
        <Stack.Screen name="SellItemPicker" component={SellItemPickerGated} />
        <Stack.Screen name="SellOutfit" component={SellOutfitGated} />
        <Stack.Screen name="SellerShipping" component={SellerShippingGated} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="ReportProblem" component={ReportProblemScreen} />
        <Stack.Screen name="EditProfile" component={EditProfileGated} />
        <Stack.Screen name="Marketplace" component={MarketplaceScreen} />
        <Stack.Screen name="ProductDetail" component={ProductDetailScreen} />
        <Stack.Screen name="Checkout" component={CheckoutGated} />
        <Stack.Screen name="Orders" component={OrdersGated} />
        <Stack.Screen name="Purchases" component={PurchasesGated} />
        <Stack.Screen name="CreateAccount" component={CreateAccountScreen} />
        <Stack.Screen name="NewPost" component={NewPostGated} options={{ presentation: "modal" }} />
        <Stack.Screen name="InstagramShare" component={InstagramShareScreen} options={{ presentation: "modal" }} />
        <Stack.Screen name="UserProfile" component={UserProfileGated} />
        <Stack.Screen name="PostDetail" component={PostDetailGated} />
        <Stack.Screen name="FindPeople" component={FindPeopleGated} />
        <Stack.Screen name="FollowList" component={FollowListGated} />
        <Stack.Screen name="Comments" component={CommentsGated} />
        <Stack.Screen name="GuessWho" component={GuessWhoGated} />
        <Stack.Screen name="DailyLookEditor" component={DailyLookEditorScreen} />
        <Stack.Screen name="Activity" component={ActivityGated} />
        <Stack.Screen name="ClientCloset" component={ClientClosetScreen} />
        <Stack.Screen name="ClientBulkAdd" component={ClientBulkAddScreen} />
        <Stack.Screen name="BrandList" component={BrandListScreen} />
        <Stack.Screen name="StylistPrices" component={StylistPricesScreen} />
        <Stack.Screen name="AccountType" component={AccountTypeGated} />
        <Stack.Screen name="MyStylists" component={MyStylistsGated} />
        <Stack.Screen name="AcceptInvite" component={AcceptInviteGated} />
        <Stack.Screen name="LiveShows" component={LiveShowsScreen} />
        <Stack.Screen name="LiveShow" component={LiveShowScreen} options={{ gestureEnabled: false }} />
        <Stack.Screen name="GoLive" component={GoLiveGated} />
        <Stack.Screen name="BidderSetup" component={BidderSetupGated} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
