import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  TextInput,
  Alert,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { Ionicons, Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { supabase } from '../lib/supabase';
import { unregisterPush } from '../lib/pushNotifications';
import { functionError } from '../context/MarketplaceContext';
import { useAccount } from '../context/AccountContext';
import { ACCOUNT_TYPE_LABELS, usePortal } from '../context/PortalContext';
import { t, languageName } from '../i18n';
import { openLink, PRIVACY_URL, SUPPORT_URL, TERMS_URL, WEBSITE_URL } from '../lib/legal';
import { usePurchasesAvailable } from '../lib/purchases';
import CurrencySheet from '../components/CurrencySheet';
import { CURRENCY_NAMES, CURRENCY_SYMBOLS, useCurrency } from '../lib/currency';

type SettingsScreenProps = {
  navigation: any;
};

type ToggleSettingsItem = {
  icon: string;
  label: string;
  toggle: true;
  value: boolean;
  onToggle: React.Dispatch<React.SetStateAction<boolean>>;
  subtitle?: string;
  onPress?: never;
};

type LinkSettingsItem = {
  icon: string;
  label: string;
  toggle?: false;
  value?: string;
  subtitle?: string;
  onPress: () => void;
  onToggle?: never;
};

type SettingsItem = ToggleSettingsItem | LinkSettingsItem;
type SettingsSection = { title: string; items: SettingsItem[] };

export default function SettingsScreen({ navigation }: SettingsScreenProps) {
  const [notifications, setNotifications] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const { isGuest } = useAccount();
  const { accountType } = usePortal();
  const purchasesAvailable = usePurchasesAvailable(isGuest);
  const { currency, setCurrency } = useCurrency();
  const [choosingCurrency, setChoosingCurrency] = useState(false);

  const deleteAccount = () => {
    Alert.alert(
      t('Delete your ModTok account?'),
      t('This permanently removes your profile, wardrobe, outfits, and listings. Completed transaction records may be retained where legally required. This cannot be undone.'),
      [
        { text: t('Cancel'), style: 'cancel' },
        {
          text: t('Delete Account'),
          style: 'destructive',
          onPress: () => Alert.alert(
            t('Final confirmation'),
            t('Are you certain you want to permanently delete your account?'),
            [
              { text: t('Keep Account'), style: 'cancel' },
              {
                text: t('Delete Permanently'),
                style: 'destructive',
                onPress: async () => {
                  try {
                    setDeletingAccount(true);
                    const { data, error } = await supabase.functions.invoke('delete-account', { body: {} });
                    if (error || !data?.deleted) throw await functionError(error, t('Account could not be deleted.'));
                    await unregisterPush();
                    await supabase.auth.signOut();
                  } catch (error: any) {
                    Alert.alert(t('Account not deleted'), error?.message ?? t('Please try again or contact support.'));
                  } finally {
                    setDeletingAccount(false);
                  }
                },
              },
            ],
          ),
        },
      ],
    );
  };

  const sections: SettingsSection[] = [
    {
      title: t('Help'),
      items: [
        {
          icon: 'bug-outline',
          label: t('Report a problem'),
          subtitle: t('Tell us what went wrong, add a screenshot'),
          onPress: () => navigation.navigate('ReportProblem'),
        },
      ],
    },
    {
      title: t('How you use ModTok'),
      items: [
        {
          icon: 'person-circle-outline',
          label: t('Edit profile'),
          onPress: () => navigation.navigate('EditProfile'),
        },
        {
          icon: 'star-outline',
          label: t('Account type'),
          value: ACCOUNT_TYPE_LABELS[accountType].title,
          subtitle: t('Stylist, influencer and brand studios'),
          onPress: () => navigation.navigate('AccountType'),
        },
        {
          icon: 'cut-outline',
          label: t('My stylist'),
          subtitle: t('Let a stylist set up and style your closet'),
          onPress: () => navigation.navigate('MyStylists'),
        },
        ...(purchasesAvailable
          ? [{
              icon: 'mail-outline',
              label: t('Add my purchases'),
              subtitle: t('Order emails become pieces in your closet'),
              onPress: () => navigation.navigate('Purchases'),
            }]
          : []),
        {
          icon: 'receipt-outline',
          label: t('Purchases and sales'),
          onPress: () => navigation.navigate('Orders'),
        },
        {
          icon: 'notifications-outline',
          label: t('Notifications'),
          toggle: true,
          value: notifications,
          onToggle: setNotifications,
        },
      ],
    },
    {
      title: t('Your app and media'),
      items: [
        {
          icon: 'language-outline',
          label: t('Language'),
          // iPhone: Settings > ModTok > Language switches between English, French, Italian and Spanish.
          onPress: () => { void Linking.openSettings(); },
          value: languageName,
        },
        {
          icon: 'cash-outline',
          label: t('Currency'),
          value: `${CURRENCY_NAMES[currency]} (${CURRENCY_SYMBOLS[currency]})`,
          subtitle: t('See prices in your own currency'),
          onPress: () => setChoosingCurrency(true),
        },
        {
          icon: 'color-palette-outline',
          label: t('Appearance'),
          onPress: () => {},
          value: t('Light'),
        },
      ],
    },
    {
      title: t('Account'),
      items: [
        ...(isGuest
          ? [{
              icon: 'sparkles-outline',
              label: t('Create a free account'),
              subtitle: t('Keep your wardrobe and buy, sell and share'),
              onPress: () => navigation.navigate('CreateAccount'),
            }]
          : []),
        {
          icon: 'trash-outline',
          label: deletingAccount ? t('Deleting account...') : isGuest ? t('Delete my guest data') : t('Delete my account'),
          subtitle: isGuest ? t('Permanently remove everything you added as a guest') : t('Permanently remove your ModTok account'),
          onPress: deleteAccount,
        },
      ],
    },
    {
      title: t('More info and support'),
      items: [
        {
          icon: 'information-circle-outline',
          label: t('About'),
          onPress: () => openLink(WEBSITE_URL),
        },
        {
          icon: 'help-circle-outline',
          label: t('Help'),
          onPress: () => openLink(SUPPORT_URL),
        },
        {
          icon: 'document-text-outline',
          label: t('Privacy Policy'),
          onPress: () => openLink(PRIVACY_URL),
        },
        {
          icon: 'newspaper-outline',
          label: t('Terms of Use'),
          onPress: () => openLink(TERMS_URL),
        },
      ],
    },
  ];

  const filteredSections = searchQuery
    ? sections
        .map((s) => ({
          ...s,
          items: s.items.filter((i) =>
            i.label.toLowerCase().includes(searchQuery.toLowerCase())
          ),
        }))
        .filter((s) => s.items.length > 0)
    : sections;

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('Settings')}</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} pointerEvents={deletingAccount ? 'none' : 'auto'}>
        {/* Search */}
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={16} color={Colors.mediumGray} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder={t('Search')}
            placeholderTextColor={Colors.mediumGray}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {/* Sections */}
        {filteredSections.map((section, si) => (
          <View key={si} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.sectionCard}>
              {section.items.map((item, ii) => (
                <TouchableOpacity
                  key={ii}
                  style={[
                    styles.row,
                    ii < section.items.length - 1 && styles.rowBorder,
                  ]}
                  onPress={item.onPress}
                  activeOpacity={item.toggle ? 1 : 0.7}
                >
                  <Ionicons
                    name={item.icon as any}
                    size={22}
                    color={Colors.textPrimary}
                    style={styles.rowIcon}
                  />
                  <View style={styles.rowContent}>
                    <Text style={styles.rowLabel}>{item.label}</Text>
                    {item.subtitle ? (
                      <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
                    ) : null}
                    {item.value && !item.toggle ? (
                      <Text style={styles.rowValue}>{item.value}</Text>
                    ) : null}
                  </View>
                  {item.toggle ? (
                    <Switch
                      value={item.value as boolean}
                      onValueChange={item.onToggle}
                      trackColor={{ false: Colors.lightGray, true: Colors.primary }}
                      thumbColor={Colors.white}
                    />
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color={Colors.mediumGray} />
                  )}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}

        {/* Log Out */}
        <TouchableOpacity
          style={styles.logoutBtn}
          activeOpacity={0.7}
          onPress={() =>
            Alert.alert(
              t('Log Out'),
              isGuest
                ? t('You are using ModTok as a guest. If you log out, the items and outfits you added will be lost. Create a free account first to keep them.')
                : t('Are you sure you want to log out?'),
              [
              { text: t('Cancel'), style: 'cancel' },
              { text: t('Log Out'), style: 'destructive', onPress: async () => { await unregisterPush(); await supabase.auth.signOut(); } },
            ])
          }
        >
          <Text style={styles.logoutText}>{t('Log Out')}</Text>
        </TouchableOpacity>

        {deletingAccount && <ActivityIndicator color={Colors.primary} style={{ marginTop: Spacing.base }} />}
        <View style={{ height: 40 }} />
      </ScrollView>
      {choosingCurrency && (
        <CurrencySheet
          value={currency}
          note={t('Shop prices are converted at today’s exchange rate and marked ≈. At checkout you always see the exact amount and currency you pay.')}
          onChange={setCurrency}
          onClose={() => setChoosingCurrency(false)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.lightGray,
    borderRadius: BorderRadius.md,
    marginHorizontal: Spacing.base,
    marginVertical: Spacing.base,
    paddingHorizontal: Spacing.md,
    height: 40,
  },
  searchIcon: {
    marginRight: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  section: {
    marginBottom: Spacing.base,
    paddingHorizontal: Spacing.base,
  },
  sectionTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
    textTransform: 'none',
  },
  sectionCard: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.white,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
  },
  rowIcon: {
    marginRight: Spacing.md,
  },
  rowContent: {
    flex: 1,
  },
  rowLabel: {
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    fontWeight: '400',
  },
  rowSubtitle: {
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  rowValue: {
    fontSize: Typography.fontSize.sm,
    color: Colors.mediumGray,
    marginTop: 2,
  },
  logoutBtn: {
    marginHorizontal: Spacing.base,
    marginTop: Spacing.sm,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  logoutText: {
    fontSize: Typography.fontSize.base,
    fontWeight: '600',
    color: Colors.primary,
  },
});
