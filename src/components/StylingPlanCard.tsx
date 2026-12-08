import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import {
  LinkBilling, StylistServices, cancelMonthlyPlan, dollars, getLinkBilling, getServices, payClosetSetup, startMonthlyPlan,
} from '../lib/stylingPayments';

const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');

/** Client side: the stylist's prices, and buttons to pay the setup fee or start/stop the monthly plan. */
export default function StylingPlanCard({ linkId, proId, stylistName }: { linkId: string; proId: string; stylistName: string }) {
  const [services, setServices] = useState<StylistServices | null>(null);
  const [billing, setBilling] = useState<LinkBilling | null>(null);
  const [busy, setBusy] = useState<'setup' | 'monthly' | 'cancel' | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, b] = await Promise.all([getServices(proId), getLinkBilling(linkId)]);
      setServices(s);
      setBilling(b);
    } catch {
      setServices(null);
    }
  }, [linkId, proId]);
  useEffect(() => { void load(); }, [load]);

  if (!services || (!services.setup_fee_cents && !services.monthly_cents) || !billing) return null;

  const run = async (kind: 'setup' | 'monthly') => {
    try {
      setBusy(kind);
      const paid = kind === 'setup' ? await payClosetSetup(linkId) : await startMonthlyPlan(linkId);
      if (paid) Alert.alert('Thank you!', kind === 'setup' ? `${stylistName} has been paid for your closet setup.` : `Your monthly plan with ${stylistName} is on.`);
    } catch (e: any) {
      Alert.alert('Payment did not go through', e?.message ?? 'Please try again.');
    } finally {
      setBusy(null);
      void load();
    }
  };

  const cancel = () => {
    if (!billing.monthly) return;
    const planId = billing.monthly.id;
    Alert.alert('Cancel your monthly plan?', 'It stays on until the end of the month you already paid for.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel plan',
        style: 'destructive',
        onPress: async () => {
          try {
            setBusy('cancel');
            await cancelMonthlyPlan(planId);
          } catch (e: any) {
            Alert.alert('Not canceled', e?.message ?? 'Please try again.');
          } finally {
            setBusy(null);
            void load();
          }
        },
      },
    ]);
  };

  const plan = billing.monthly;
  return (
    <View style={styles.wrap}>
      {!!services.setup_fee_cents && (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Closet setup</Text>
            <Text style={styles.text}>{dollars(services.setup_fee_cents)} one time</Text>
          </View>
          {billing.setupPaid ? (
            <View style={styles.paid}><Ionicons name="checkmark" size={14} color={Colors.green} /><Text style={styles.paidText}>Paid</Text></View>
          ) : (
            <TouchableOpacity style={styles.payBtn} onPress={() => run('setup')} disabled={!!busy}>
              {busy === 'setup' ? <ActivityIndicator color={Colors.white} size="small" /> : <Text style={styles.payText}>Pay</Text>}
            </TouchableOpacity>
          )}
        </View>
      )}
      {!!services.monthly_cents && (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Monthly plan · {dollars(services.monthly_cents)}/month</Text>
            {!!services.monthly_includes && <Text style={styles.text}>{services.monthly_includes}</Text>}
            {plan?.status === 'canceling' && <Text style={styles.warn}>Ends {shortDate(plan.current_period_end)}</Text>}
            {plan?.status === 'past_due' && <Text style={styles.warn}>Last payment failed. Check your card.</Text>}
            {plan?.status === 'active' && !!plan.current_period_end && <Text style={styles.text}>Renews {shortDate(plan.current_period_end)}</Text>}
          </View>
          {plan && plan.status !== 'canceling' ? (
            <TouchableOpacity onPress={cancel} disabled={!!busy}>
              {busy === 'cancel' ? <ActivityIndicator color={Colors.primary} size="small" /> : <Text style={styles.cancelText}>Cancel</Text>}
            </TouchableOpacity>
          ) : !plan ? (
            <TouchableOpacity style={styles.payBtn} onPress={() => run('monthly')} disabled={!!busy}>
              {busy === 'monthly' ? <ActivityIndicator color={Colors.white} size="small" /> : <Text style={styles.payText}>Start</Text>}
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderTopWidth: 1, borderTopColor: Colors.lightGray, paddingTop: Spacing.md, gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  title: { fontSize: Typography.fontSize.sm, fontWeight: '700', color: Colors.textPrimary },
  text: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  warn: { fontSize: Typography.fontSize.xs, color: Colors.primaryDark, marginTop: 2 },
  payBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingHorizontal: Spacing.base, paddingVertical: 8, minWidth: 70, alignItems: 'center' },
  payText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.sm },
  paid: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  paidText: { color: Colors.green, fontWeight: '700', fontSize: Typography.fontSize.sm },
  cancelText: { color: Colors.textSecondary, fontWeight: '600', fontSize: Typography.fontSize.sm },
});
