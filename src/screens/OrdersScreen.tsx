import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AppModal from '../components/AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useMarketplace } from '../context/MarketplaceContext';
import { MarketplaceOrder, OrderStatus, PACKAGE_SIZE_LABELS, RETURN_DAYS, formatMoney } from '../types/marketplace';
import { formatDate, t } from '../i18n';
import { sizeText } from '../lib/sizes';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';

/** "Silk skirt (Size M)", so the seller packs the right one. */
const withSize = (piece: { title?: string; size?: string | null }) =>
  piece.size ? `${piece.title ?? ''} (${sizeText(piece.size)})` : piece.title ?? '';

const DAY_MS = 24 * 60 * 60 * 1000;

/** EU right of withdrawal: orders from professional sellers can be returned within 14 days of delivery. */
function canRequestReturn(order: MarketplaceOrder): boolean {
  if (order.seller_type !== 'professional' || order.return_requested_at) return false;
  if (order.status === 'shipped') return true;
  if (order.status !== 'delivered') return false;
  return !order.delivered_at || Date.now() - Date.parse(order.delivered_at) <= RETURN_DAYS * DAY_MS;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: t('Awaiting payment'),
  paid: t('Paid'),
  processing: t('Preparing to ship'),
  shipped: t('Shipped'),
  delivered: t('Delivered'),
  canceled: t('Canceled'),
  refund_pending: t('Refund processing'),
  partially_refunded: t('Partially refunded'),
  refunded: t('Refunded'),
  disputed: t('Under review'),
};

type OrdersTab = 'Purchases' | 'Sales';

type CardAction = 'mark_processing' | 'confirm_delivered' | 'refund' | 'retry_label' | 'dropped_off' | 'request_return';

function OrderCard({ order, tab, onShip, onAction }: {
  order: MarketplaceOrder;
  tab: OrdersTab;
  onShip: () => void;
  onAction: (action: CardAction) => void;
}) {
  const bundleItems = order.listing_snapshot.items ?? [];
  const outfitPieces = order.listing_snapshot.pieces ?? [];
  const isOpenSale = tab === 'Sales' && ['paid', 'processing'].includes(order.status);
  const labelStatus = order.label_status ?? 'none';
  const image = order.listing_snapshot.image_urls?.[0];
  const title = order.listing_snapshot.title || t('Marketplace item');
  const otherParty = tab === 'Purchases'
    ? order.seller?.display_name || order.seller?.username || 'Seller'
    : order.buyer?.display_name || order.buyer?.username || 'Buyer';

  return (
    <View style={styles.orderCard}>
      <View style={styles.orderTop}>
        <View style={styles.orderImageFrame}>
          {image ? <Image source={{ uri: image }} style={styles.orderImage} resizeMode="contain" /> : <Ionicons name="shirt-outline" size={31} color={Colors.mediumGray} />}
        </View>
        <View style={styles.orderCopy}>
          <Text style={styles.orderTitle} numberOfLines={2}>{title}</Text>
          <Text style={styles.orderParty}>{tab === 'Purchases' ? t('Seller') : t('Buyer')}: {otherParty}</Text>
          {!!order.listing_snapshot.size && bundleItems.length === 0 && (
            <Text style={styles.orderParty}>{sizeText(order.listing_snapshot.size)}</Text>
          )}
          {bundleItems.length > 0 && (
            <Text style={styles.orderParty} numberOfLines={2}>{bundleItems.map((item) => withSize(item)).join(' · ')}</Text>
          )}
          {outfitPieces.length > 0 && (
            <Text style={styles.orderParty} numberOfLines={2}>{t('Outfit: {pieces}', { pieces: outfitPieces.map((piece) => withSize(piece)).join(' · ') })}</Text>
          )}
          <Text style={styles.orderPrice}>{formatMoney(order.total_amount_cents, order.currency)}</Text>
          {tab === 'Sales' && (
            <Text style={styles.orderParty}>{t('You receive {amount}', { amount: formatMoney(order.seller_net_cents, order.currency) })}</Text>
          )}
        </View>
        <View style={styles.statusPill}><Text style={styles.statusText}>{STATUS_LABELS[order.status]}</Text></View>
      </View>

      {isOpenSale && labelStatus === 'purchased' && order.label_url && (
        <View style={styles.labelBox}>
          <View style={styles.labelHeader}>
            <Ionicons name="print-outline" size={20} color={Colors.green} />
            <Text style={styles.labelTitle}>{t('Prepaid label ready')}</Text>
          </View>
          <Text style={styles.labelText}>
            {t("Print it and tape it to the package{box}, then drop it off with {carrier}. The buyer is updated automatically when it's scanned.", {
              box: order.package_size ? ` (${t('{size} box', { size: PACKAGE_SIZE_LABELS[order.package_size].toLowerCase() })})` : '',
              carrier: order.tracking_carrier ?? t('the carrier'),
            })}
          </Text>
          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.primaryAction} onPress={() => Linking.openURL(order.label_url!)}>
              <Text style={styles.primaryActionText}>{t('Open label')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryAction} onPress={() => onAction('dropped_off')}>
              <Text style={styles.secondaryActionText}>{t('I dropped it off')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {isOpenSale && labelStatus === 'pending' && (
        <View style={styles.labelBox}>
          <View style={styles.labelHeader}>
            <ActivityIndicator size="small" color={Colors.primary} />
            <Text style={styles.labelTitle}>{t('Creating your prepaid label…')}</Text>
          </View>
          <Text style={styles.labelText}>{t('Pull down to refresh in a few seconds.')}</Text>
        </View>
      )}

      {isOpenSale && labelStatus === 'failed' && (
        <View style={[styles.labelBox, styles.labelBoxProblem]}>
          <View style={styles.labelHeader}>
            <Ionicons name="alert-circle-outline" size={20} color={Colors.primaryDark} />
            <Text style={styles.labelTitle}>{t('No label yet')}</Text>
          </View>
          {!!order.label_error && <Text style={styles.labelText}>{t(order.label_error)}</Text>}
          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.primaryAction} onPress={() => onAction('retry_label')}>
              <Text style={styles.primaryActionText}>{t('Get label')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {tab === 'Sales' && ['paid', 'processing', 'shipped'].includes(order.status) && (
        <View style={styles.addressBox}>
          <Text style={styles.addressLabel}>{t('SHIP TO')}</Text>
          <Text style={styles.addressText}>{order.shipping_address.name}</Text>
          <Text style={styles.addressText}>{order.shipping_address.line1}{order.shipping_address.line2 ? `, ${order.shipping_address.line2}` : ''}</Text>
          {order.shipping_address.country === 'FR' ? (
            <Text style={styles.addressText}>{order.shipping_address.postal_code} {order.shipping_address.city}</Text>
          ) : (
            <Text style={styles.addressText}>{order.shipping_address.city}, {order.shipping_address.state} {order.shipping_address.postal_code}</Text>
          )}
          {order.shipping_address.country === 'CA' && <Text style={styles.addressText}>{t('Canada')}</Text>}
          {order.shipping_address.country === 'FR' && <Text style={styles.addressText}>{t('France')}</Text>}
        </View>
      )}

      {order.tracking_number ? (
        <TouchableOpacity style={styles.trackingRow} disabled={!order.tracking_url} onPress={() => order.tracking_url && Linking.openURL(order.tracking_url)}>
          <Ionicons name="navigate-outline" size={17} color={Colors.primary} />
          <Text style={styles.trackingText}>{order.tracking_carrier}: {order.tracking_number}</Text>
          {!!order.tracking_url && <Ionicons name="open-outline" size={15} color={Colors.primary} />}
        </TouchableOpacity>
      ) : null}

      {!!order.return_requested_at && (
        <View style={[styles.labelBox, styles.labelBoxProblem]}>
          <View style={styles.labelHeader}>
            <Ionicons name="return-down-back-outline" size={20} color={Colors.primaryDark} />
            <Text style={styles.labelTitle}>{t('Return requested on {date}', { date: formatDate(order.return_requested_at) })}</Text>
          </View>
          {!!order.return_reason && <Text style={styles.labelText}>“{order.return_reason}”</Text>}
          <Text style={styles.labelText}>
            {tab === 'Sales'
              ? t('The buyer is sending the item back. When it arrives, tap Refund buyer (within 14 days). The refund includes the original shipping.')
              : t('Send the item back to the seller within 14 days (return shipping is yours). The seller refunds you, including the original shipping, once it arrives.')}
          </Text>
          {tab === 'Purchases' && !!order.return_address?.line1 && (
            <View style={styles.addressBox}>
              <Text style={styles.addressLabel}>{t('SEND IT BACK TO')}</Text>
              {!!order.return_address.name && <Text style={styles.addressText}>{order.return_address.name}</Text>}
              <Text style={styles.addressText}>{order.return_address.line1}{order.return_address.line2 ? `, ${order.return_address.line2}` : ''}</Text>
              <Text style={styles.addressText}>{order.return_address.postal_code} {order.return_address.city}</Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.actionRow}>
        {tab === 'Purchases' && canRequestReturn(order) && (
          <TouchableOpacity style={styles.secondaryAction} onPress={() => onAction('request_return')}><Text style={styles.secondaryActionText}>{t('Return it')}</Text></TouchableOpacity>
        )}
        {tab === 'Sales' && order.status === 'paid' && (
          <TouchableOpacity style={styles.secondaryAction} onPress={() => onAction('mark_processing')}><Text style={styles.secondaryActionText}>{t('Start preparing')}</Text></TouchableOpacity>
        )}
        {isOpenSale && labelStatus !== 'purchased' && labelStatus !== 'pending' && (
          <TouchableOpacity style={labelStatus === 'failed' ? styles.secondaryAction : styles.primaryAction} onPress={onShip}>
            <Text style={labelStatus === 'failed' ? styles.secondaryActionText : styles.primaryActionText}>
              {labelStatus === 'failed' ? t('Shipped another way') : t('Add tracking')}
            </Text>
          </TouchableOpacity>
        )}
        {tab === 'Purchases' && order.status === 'shipped' && (
          <TouchableOpacity style={styles.primaryAction} onPress={() => onAction('confirm_delivered')}><Text style={styles.primaryActionText}>{t('Confirm delivery')}</Text></TouchableOpacity>
        )}
        {tab === 'Sales' && ['paid', 'processing', 'shipped', 'delivered'].includes(order.status) && (
          <TouchableOpacity style={styles.refundAction} onPress={() => onAction('refund')}><Text style={styles.refundActionText}>{t('Refund buyer')}</Text></TouchableOpacity>
        )}
      </View>
    </View>
  );
}

export default function OrdersScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { purchases, sales, loading, refreshOrders, runOrderAction } = useMarketplace();
  const [tab, setTab] = useState<OrdersTab>(route.params?.initialTab === 'Sales' ? 'Sales' : 'Purchases');
  const [shippingOrder, setShippingOrder] = useState<MarketplaceOrder | null>(null);
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useFocusEffect(useCallback(() => {
    refreshOrders().catch((error) => console.error('Order refresh failed:', error));
  }, [refreshOrders]));

  const orders = tab === 'Purchases' ? purchases : sales;

  const runAction = (order: MarketplaceOrder, action: CardAction) => {
    if (action === 'retry_label') {
      setSaving(true);
      runOrderAction({ action: 'retry_label', order_id: order.id })
        .then((updated) => {
          if (updated.label_status === 'failed') {
            Alert.alert(t('Label not created'), updated.label_error ?? t('Please try again, or ship another way and add tracking.'));
          }
        })
        .catch((error: any) => Alert.alert(t('Could not create label'), error?.message ?? t('Please try again.')))
        .finally(() => setSaving(false));
      return;
    }
    if (action === 'request_return') {
      Alert.alert(
        t('Return this order?'),
        t('You bought from a professional seller, so you can return it within {days} days of delivery and get a refund. You pay the return shipping.', { days: RETURN_DAYS }),
        [
          { text: t('Cancel'), style: 'cancel' },
          {
            text: t('Return it'),
            onPress: async () => {
              try {
                setSaving(true);
                await runOrderAction({ action: 'request_return', order_id: order.id });
                Alert.alert(t('Return requested'), t('The seller has been told. Pack the item and send it to the address shown on your order.'));
              } catch (error: any) {
                Alert.alert(t('Could not update order'), error?.message ?? t('Please try again.'));
              } finally {
                setSaving(false);
              }
            },
          },
        ],
      );
      return;
    }
    const labels = {
      mark_processing: [t('Prepare order?'), t('This tells the buyer you are getting their item ready.')],
      confirm_delivered: [t('Confirm delivery?'), t('Confirm that you received this item.')],
      refund: [t('Refund this order?'), t('The full payment will be returned and the seller transfer will be reversed. An unused label is refunded too.')],
      dropped_off: [t('Dropped off?'), t('The buyer will see the order as shipped, with the tracking from your label.')],
    } as const;
    Alert.alert(labels[action][0], labels[action][1], [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: action === 'refund' ? t('Refund') : t('Confirm'),
        style: action === 'refund' ? 'destructive' : 'default',
        onPress: async () => {
          try {
            setSaving(true);
            await runOrderAction({ action: action === 'dropped_off' ? 'mark_shipped' : action, order_id: order.id });
          } catch (error: any) {
            Alert.alert(t('Could not update order'), error?.message ?? t('Please try again.'));
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  const openShipping = (order: MarketplaceOrder) => {
    setShippingOrder(order);
    setCarrier(order.tracking_carrier ?? '');
    setTracking(order.tracking_number ?? '');
    setTrackingUrl(order.tracking_url ?? '');
  };

  const saveShipping = async () => {
    if (!shippingOrder || !carrier.trim() || !tracking.trim()) {
      Alert.alert(t('Add tracking'), t('Carrier and tracking number are required.'));
      return;
    }
    try {
      setSaving(true);
      await runOrderAction({
        action: 'mark_shipped',
        order_id: shippingOrder.id,
        tracking_carrier: carrier,
        tracking_number: tracking,
        tracking_url: trackingUrl,
      });
      setShippingOrder(null);
      Alert.alert(t('Marked as shipped'), t('The buyer can now see the tracking details.'));
    } catch (error: any) {
      Alert.alert(t('Could not add tracking'), error?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}><Ionicons name="chevron-back" size={25} color={Colors.textPrimary} /></TouchableOpacity>
        <Text style={styles.headerTitle}>{t('Orders')}</Text>
        <TouchableOpacity style={styles.backButton} onPress={refreshOrders}><Ionicons name="refresh" size={20} color={Colors.textPrimary} /></TouchableOpacity>
      </View>

      <View style={styles.tabs}>
        {(['Purchases', 'Sales'] as OrdersTab[]).map((item) => (
          <TouchableOpacity key={item} style={[styles.tab, tab === item && styles.activeTab]} onPress={() => setTab(item)}>
            <Text style={[styles.tabText, tab === item && styles.activeTabText]}>{item === 'Purchases' ? t('My Purchases') : t('My Sales')}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={orders}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, orders.length === 0 && styles.emptyList]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refreshOrders} tintColor={Colors.primary} />}
        renderItem={({ item }) => (
          <OrderCard order={item} tab={tab} onShip={() => openShipping(item)} onAction={(action) => runAction(item, action)} />
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name={tab === 'Purchases' ? 'bag-check-outline' : 'cube-outline'} size={48} color={Colors.mediumGray} />
            <Text style={styles.emptyTitle}>{tab === 'Purchases' ? t('No purchases yet') : t('No sales yet')}</Text>
            <Text style={styles.emptyText}>{tab === 'Purchases' ? t('Items you buy will appear here with shipping updates.') : t('Paid orders from your listings will appear here.')}</Text>
          </View>
        }
      />

      {saving && <View style={styles.savingOverlay}><ActivityIndicator color={Colors.white} /></View>}

      <AppModal sheet visible={!!shippingOrder} transparent animationType="slide" onRequestClose={() => setShippingOrder(null)}>
        <View style={styles.modalOverlay} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>{t('Add shipping tracking')}</Text>
          <Text style={styles.inputLabel}>{t('CARRIER')}</Text>
          <TextInput style={styles.input} value={carrier} onChangeText={setCarrier} placeholder={t('USPS, UPS, FedEx...')} placeholderTextColor={Colors.mediumGray} />
          <Text style={styles.inputLabel}>{t('TRACKING NUMBER')}</Text>
          <TextInput style={styles.input} value={tracking} onChangeText={setTracking} placeholder={t('Tracking number')} placeholderTextColor={Colors.mediumGray} autoCapitalize="characters" />
          <Text style={styles.inputLabel}>{t('TRACKING LINK (OPTIONAL)')}</Text>
          <TextInput style={styles.input} value={trackingUrl} onChangeText={setTrackingUrl} placeholder={t('https://...')} placeholderTextColor={Colors.mediumGray} autoCapitalize="none" keyboardType="url" />
          <View style={styles.sheetFooter}>
            <TouchableOpacity style={styles.cancelButton} onPress={() => setShippingOrder(null)} disabled={saving}><Text style={styles.cancelText}>{t('Cancel')}</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.saveButton, saving && styles.disabled]} onPress={saveShipping} disabled={saving}><Text style={styles.saveText}>{saving ? t('Saving...') : t('Save tracking')}</Text></TouchableOpacity>
          </View>
        </View>
      </AppModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  tabs: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.base },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  activeTab: { backgroundColor: Colors.black, borderColor: Colors.black },
  tabText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  activeTabText: { color: Colors.white },
  list: { paddingHorizontal: Spacing.base, paddingBottom: Spacing.xxl },
  emptyList: { flexGrow: 1 },
  orderCard: { marginBottom: Spacing.base, padding: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  orderTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  orderImageFrame: { width: 70, height: 92, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background, borderRadius: BorderRadius.md, overflow: 'hidden' },
  orderImage: { width: '100%', height: '100%' },
  orderCopy: { flex: 1, minWidth: 0 },
  orderTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800', lineHeight: 20 },
  orderParty: { marginTop: 4, color: Colors.textSecondary, fontSize: Typography.fontSize.xs },
  orderPrice: { marginTop: 6, color: Colors.primaryDark, fontSize: Typography.fontSize.md, fontWeight: '800' },
  statusPill: { maxWidth: 100, paddingHorizontal: Spacing.sm, paddingVertical: 6, borderRadius: BorderRadius.pill, backgroundColor: '#F9E5E1' },
  statusText: { color: Colors.primaryDark, fontSize: 10, fontWeight: '800', textAlign: 'center' },
  labelBox: { marginTop: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: '#EAF6EF' },
  labelBoxProblem: { backgroundColor: '#F9E5E1' },
  labelHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  labelTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  labelText: { marginTop: 4, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 17 },
  addressBox: { marginTop: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: Colors.background },
  addressLabel: { color: Colors.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginBottom: 4 },
  addressText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, lineHeight: 19 },
  trackingRow: { marginTop: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: Spacing.sm },
  trackingText: { flex: 1, color: Colors.primaryDark, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  actionRow: { marginTop: Spacing.md, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  primaryAction: { minHeight: 40, justifyContent: 'center', paddingHorizontal: Spacing.base, borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  primaryActionText: { color: Colors.white, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  secondaryAction: { minHeight: 40, justifyContent: 'center', paddingHorizontal: Spacing.base, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder },
  secondaryActionText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  refundAction: { minHeight: 40, justifyContent: 'center', paddingHorizontal: Spacing.base, borderRadius: BorderRadius.pill },
  refundActionText: { color: Colors.primaryDark, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.xxl, paddingBottom: 80 },
  emptyTitle: { marginTop: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  emptyText: { marginTop: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 20, textAlign: 'center' },
  savingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { padding: Spacing.base, paddingBottom: Spacing.xl, backgroundColor: Colors.white, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
  sheetHandle: { width: 42, height: 4, alignSelf: 'center', marginBottom: Spacing.md, borderRadius: 2, backgroundColor: Colors.cardBorder },
  sheetTitle: { marginBottom: Spacing.lg, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  inputLabel: { marginTop: Spacing.sm, marginBottom: 6, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.5 },
  input: { minHeight: 50, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, color: Colors.textPrimary, fontSize: Typography.fontSize.base },
  sheetFooter: { marginTop: Spacing.lg, flexDirection: 'row', gap: Spacing.sm },
  cancelButton: { flex: 0.85, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.cardBorder },
  cancelText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '700' },
  saveButton: { flex: 1.4, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  disabled: { backgroundColor: Colors.mediumGray },
  saveText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
});
