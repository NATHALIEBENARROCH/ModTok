import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AppModal from '../components/AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import LiveVideo, { prepareLiveVideo } from '../lib/liveVideo';
import {
  Bidder,
  LiveChatLine,
  LiveLot,
  LiveShow,
  blockPerson,
  closeLot,
  endShowAndCharge,
  getBidder,
  getChat,
  getLots,
  getShow,
  minNextBid,
  openLot,
  placeBid,
  removeChat,
  reportChat,
  sendChat,
  videoPass,
  watchShow,
} from '../lib/liveAuctions';
import TryOnSheet from '../components/TryOnSheet';
import { tryOnCategory } from '../lib/tryOn';
import { formatMoney } from '../types/marketplace';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { t, tn } from '../i18n';
import { sizeText } from '../lib/sizes';

const DURATIONS = [15, 30, 60];

/** Chat lines from the server carry data; the sentence is written in the phone's language. */
function chatText(line: LiveChatLine, currency: string): string {
  const cents = Number(line.body);
  switch (line.kind) {
    case 'bid': return t('bid {amount}', { amount: formatMoney(cents, currency) });
    case 'win': return t('won it for {amount}!', { amount: formatMoney(cents, currency) });
    case 'open': return t('Bidding is open: {title}', { title: line.body });
    case 'nobid': return t('No bids on {title}', { title: line.body });
    case 'gone': return t('{title} is no longer available. Nobody is charged.', { title: line.body });
    case 'start': return t('The show has started. Welcome!');
    case 'end': return t('The show has ended. Thanks for watching!');
    default: return line.body;
  }
}

function hostName(show: LiveShow | null): string {
  return show?.host?.display_name || show?.host?.username || t('Seller');
}

export default function LiveShowScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const showId: string = route.params?.showId;

  const [userId, setUserId] = useState<string | null>(null);
  const [show, setShow] = useState<LiveShow | null>(null);
  const [lots, setLots] = useState<LiveLot[]>([]);
  const [chat, setChat] = useState<LiveChatLine[]>([]);
  const [pass, setPass] = useState<{ url: string; token: string; is_host: boolean } | null>(null);
  const [videoProblem, setVideoProblem] = useState<string | null>(null);
  const [bidder, setBidder] = useState<Bidder | null>(null);
  const [now, setNow] = useState(Date.now());
  const [message, setMessage] = useState('');
  const [bidding, setBidding] = useState(false);
  const [customVisible, setCustomVisible] = useState(false);
  const [customAmount, setCustomAmount] = useState('');
  const [hostPanel, setHostPanel] = useState(false);
  const [duration, setDuration] = useState(30);
  const [ending, setEnding] = useState(false);
  const [tryOnVisible, setTryOnVisible] = useState(false);
  const [blocked, setBlocked] = useState<string[]>([]);
  const closing = useRef<Set<string>>(new Set());
  const chatList = useRef<FlatList<LiveChatLine>>(null);

  const isHost = !!show && !!userId && show.host_id === userId;
  const ended = show?.status === 'ended';

  prepareLiveVideo();

  const upsertLot = useCallback((lot: LiveLot) => {
    setLots((prev) => {
      const next = prev.some((l) => l.id === lot.id) ? prev.map((l) => (l.id === lot.id ? { ...l, ...lot } : l)) : [...prev, lot];
      return next.sort((a, b) => a.position - b.position);
    });
  }, []);

  const reload = useCallback(async () => {
    try {
      const [nextShow, nextLots] = await Promise.all([getShow(showId), getLots(showId)]);
      if (nextShow) setShow(nextShow);
      setLots(nextLots);
    } catch {
      // Keep what is on screen; the next refresh will try again.
    }
  }, [showId]);

  // First load, video pass and live updates.
  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!active) return;
      setUserId(session?.user?.id ?? null);
      await reload();
      try {
        const lines = await getChat(showId);
        if (active) setChat(lines);
      } catch {
        // Chat history is optional.
      }
      getBidder().then((b) => active && setBidder(b)).catch(() => undefined);
      try {
        const nextPass = await videoPass(showId);
        if (active) setPass(nextPass);
      } catch (error: any) {
        if (active) setVideoProblem(error?.message ?? t('Live video is not available right now.'));
      }
    })();
    const stop = watchShow(showId, {
      onLot: upsertLot,
      onChat: (line) => setChat((prev) => (prev.some((l) => l.id === line.id) ? prev : [...prev.slice(-80), line])),
      onChatRemoved: (id) => setChat((prev) => prev.filter((l) => l.id !== id)),
      onShow: (changes) => setShow((prev) => (prev ? { ...prev, ...changes } : prev)),
    });
    // Safety net in case live updates are slow: refresh every few seconds.
    const poll = setInterval(reload, 5000);
    return () => {
      active = false;
      stop();
      clearInterval(poll);
    };
  }, [showId, reload, upsertLot]);

  // Refresh the card and address after coming back from the bidder setup screen.
  useEffect(() => navigation.addListener('focus', () => {
    getBidder().then(setBidder).catch(() => undefined);
  }), [navigation]);

  // Countdown clock.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const openLotNow = lots.find((lot) => lot.status === 'open') ?? null;
  const lastClosed = useMemo(
    () => [...lots].filter((lot) => lot.closed_at && ['sold', 'unsold', 'canceled'].includes(lot.status))
      .sort((a, b) => String(b.closed_at).localeCompare(String(a.closed_at)))[0] ?? null,
    [lots],
  );
  const showResult = !openLotNow && lastClosed && now - new Date(lastClosed.closed_at!).getTime() < 8000;
  const lot = openLotNow ?? (showResult ? lastClosed : null);
  const secondsLeft = openLotNow?.ends_at ? Math.max(0, Math.ceil((new Date(openLotNow.ends_at).getTime() - now) / 1000)) : 0;
  const queued = lots.filter((l) => l.status === 'queued');
  const nextBid = openLotNow ? minNextBid(openLotNow) : 0;
  const leading = !!openLotNow && openLotNow.leader_id === userId;

  // When the countdown ends, any phone watching asks the server to close the item.
  useEffect(() => {
    if (!openLotNow || secondsLeft > 0 || closing.current.has(openLotNow.id)) return;
    closing.current.add(openLotNow.id);
    closeLot(openLotNow.id).finally(() => setTimeout(reload, 600));
  }, [openLotNow, secondsLeft, reload]);

  useEffect(() => {
    if (chat.length) setTimeout(() => chatList.current?.scrollToEnd({ animated: true }), 50);
  }, [chat.length]);

  const needBidderSetup = () => {
    Alert.alert(
      t('Ready to bid?'),
      t('Add a card and your shipping address once. If you win, your card is charged when the show ends, with one shipping fee for everything you win from this seller.'),
      [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Set up'), onPress: () => navigation.navigate('BidderSetup') },
      ],
    );
  };

  const bid = async (amount: number) => {
    if (!openLotNow || bidding) return;
    if (!bidder?.ready) {
      needBidderSetup();
      return;
    }
    setBidding(true);
    try {
      const updated = await placeBid(openLotNow.id, amount);
      upsertLot(updated);
      setCustomVisible(false);
    } catch (error: any) {
      Alert.alert(t('Bid not placed'), error?.message ?? t('Please try again.'));
      reload();
    } finally {
      setBidding(false);
    }
  };

  const submitCustom = () => {
    const amount = Math.round(parseFloat(customAmount.replace(',', '.')) * 100);
    if (!Number.isFinite(amount) || amount < nextBid) {
      Alert.alert(t('Bid too low'), t('The bid must be at least {amount}.', { amount: formatMoney(nextBid, openLotNow?.currency) }));
      return;
    }
    bid(amount);
  };

  const send = async () => {
    const body = message.trim();
    if (!body) return;
    setMessage('');
    try {
      await sendChat(showId, body);
    } catch (error: any) {
      Alert.alert(t('Message not sent'), error?.message ?? t('Please try again.'));
    }
  };

  const startLot = async (target: LiveLot) => {
    try {
      upsertLot(await openLot(target.id, duration));
      setHostPanel(false);
    } catch (error: any) {
      Alert.alert(t('Could not start'), error?.message ?? t('Please try again.'));
      reload();
    }
  };

  const endShow = () => {
    Alert.alert(
      t('End the show?'),
      t('Items not auctioned yet stay on sale in your shop. Winners are charged now, one payment each with one shipping fee.'),
      [
        { text: t('Keep going'), style: 'cancel' },
        {
          text: t('End show'),
          style: 'destructive',
          onPress: async () => {
            setEnding(true);
            try {
              const result = await endShowAndCharge(showId);
              Alert.alert(
                t('Show ended'),
                result.charged + result.needs_action + result.failed === 0
                  ? t('No items were won in this show.')
                  : t('{charged} winners paid. {waiting} still need to pay; we sent them a notification.', {
                    charged: result.charged,
                    waiting: result.needs_action + result.failed,
                  }),
                [{ text: t('OK'), onPress: () => navigation.goBack() }],
              );
            } catch (error: any) {
              Alert.alert(t('Could not end the show'), error?.message ?? t('Please try again.'));
            } finally {
              setEnding(false);
            }
          },
        },
      ],
    );
  };

  // Report, block and remove (Apple asks for these wherever people can post).
  const sendReport = (line: LiveChatLine, subject: string) => {
    if (!show) return;
    const reasons = ['Harassment or hate', 'Spam or scam', 'Nudity or violence', 'Something else'];
    Alert.alert(t('Report {name}', { name: subject }), t('Why are you reporting this? The ModTok team reviews every report within 24 hours.'), [
      ...reasons.map((reason) => ({
        text: t(reason),
        onPress: async () => {
          try {
            await reportChat(show, line, reason);
            Alert.alert(t('Thank you'), t('Your report was sent to the ModTok team.'));
          } catch (error: any) {
            Alert.alert(t('Report not sent'), error?.message ?? t('Please try again.'));
          }
        },
      })),
      { text: t('Cancel'), style: 'cancel' as const },
    ]);
  };

  const block = (personId: string, name: string) => {
    Alert.alert(t('Block {name}?', { name }), t('You will no longer see their messages, and they cannot chat or bid in your shows.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Block'),
        style: 'destructive',
        onPress: async () => {
          try {
            await blockPerson(personId);
            setBlocked((prev) => [...prev, personId]);
            if (show && personId === show.host_id) navigation.goBack();
          } catch (error: any) {
            Alert.alert(t('Could not block'), error?.message ?? t('Please try again.'));
          }
        },
      },
    ]);
  };

  const lineOptions = (line: LiveChatLine) => {
    if (!['chat', 'bid', 'win'].includes(line.kind) || !line.user_id) return;
    const name = line.name || t('Someone');
    const mine = line.user_id === userId;
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if ((mine || isHost) && line.kind === 'chat') {
      buttons.push({
        text: t('Remove message'),
        style: 'destructive',
        onPress: () => removeChat(line.id)
          .then(() => setChat((prev) => prev.filter((l) => l.id !== line.id)))
          .catch((error: any) => Alert.alert(t('Could not remove'), error?.message ?? t('Please try again.'))),
      });
    }
    if (!mine) {
      buttons.push({ text: t('Report'), onPress: () => sendReport(line, name) });
      buttons.push({ text: t('Block {name}', { name }), style: 'destructive', onPress: () => block(line.user_id!, name) });
      buttons.push({ text: t('See profile'), onPress: () => navigation.navigate('UserProfile', { userId: line.user_id }) });
    }
    if (buttons.length === 0) return;
    Alert.alert(name, line.kind === 'chat' ? line.body : undefined, [...buttons, { text: t('Cancel'), style: 'cancel' }]);
  };

  const showOptions = () => {
    if (!show || isHost) return;
    const host = hostName(show);
    const fake: LiveChatLine = { id: 0, show_id: show.id, user_id: show.host_id, name: host, body: `[the live show itself] ${show.title}`, kind: 'chat', created_at: new Date().toISOString() };
    Alert.alert(show.title, undefined, [
      { text: t('Report this show'), onPress: () => sendReport(fake, host) },
      { text: t('Block {name}', { name: host }), style: 'destructive', onPress: () => block(show.host_id, host) },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  const leave = () => {
    if (isHost && !ended) {
      Alert.alert(t('Leave your show?'), t('Your show stays live until you end it. You can come back from ModTok Live.'), [
        { text: t('Stay'), style: 'cancel' },
        { text: t('Leave'), onPress: () => navigation.goBack() },
        { text: t('End show'), style: 'destructive', onPress: endShow },
      ]);
      return;
    }
    navigation.goBack();
  };

  const tryOnKind = lot ? tryOnCategory(lot.category) : null;
  const currency = lots[0]?.currency ?? 'usd';

  return (
    <View style={styles.root}>
      {pass && !ended ? (
        <LiveVideo url={pass.url} token={pass.token} isHost={pass.is_host} onError={(error) => setVideoProblem(error.message)} />
      ) : (
        <View style={styles.noVideo}>
          {lot?.image_url ? <Image source={{ uri: lot.image_url }} style={styles.noVideoImage} resizeMode="contain" /> : null}
          <Text style={styles.noVideoText}>
            {ended ? t('This show has ended.') : videoProblem ? videoProblem : t('Connecting…')}
          </Text>
        </View>
      )}

      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents="box-none">
          {/* Top bar */}
          <View style={styles.topBar}>
            <TouchableOpacity
              style={styles.hostChip}
              onPress={() => show && navigation.navigate('UserProfile', { userId: show.host_id })}
            >
              {show?.host?.avatar_url ? (
                <Image source={{ uri: show.host.avatar_url }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarEmpty]}><Ionicons name="person" size={14} color={Colors.white} /></View>
              )}
              <View style={{ flexShrink: 1 }}>
                <Text style={styles.hostName} numberOfLines={1}>{hostName(show)}</Text>
                <Text style={styles.showTitle} numberOfLines={1}>{show?.title ?? ''}</Text>
              </View>
            </TouchableOpacity>
            {!ended && <View style={styles.liveBadge}><Text style={styles.liveText}>{t('LIVE')}</Text></View>}
            {!isHost && show && (
              <TouchableOpacity style={styles.more} onPress={showOptions} accessibilityLabel={t('More options')}>
                <Ionicons name="ellipsis-horizontal" size={20} color={Colors.white} />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.close} onPress={leave} accessibilityLabel={t('Close')}>
              <Ionicons name="close" size={24} color={Colors.white} />
            </TouchableOpacity>
          </View>

          <View style={{ flex: 1 }} pointerEvents="box-none" />

          {/* Try it on (viewers) */}
          {lot && tryOnKind && !isHost && lot.image_url && (
            <TouchableOpacity style={styles.tryOn} onPress={() => setTryOnVisible(true)}>
              <Ionicons name="sparkles" size={18} color={Colors.white} />
              <Text style={styles.tryOnText}>{t('Try it on')}</Text>
            </TouchableOpacity>
          )}

          {/* Chat */}
          <FlatList
            ref={chatList}
            style={styles.chat}
            data={chat.filter((line) => !line.user_id || !blocked.includes(line.user_id)).slice(-40)}
            keyExtractor={(line) => String(line.id)}
            renderItem={({ item }) => {
              const announcement = ['open', 'nobid', 'gone', 'start', 'end'].includes(item.kind);
              return (
                <Text
                  style={[styles.chatLine, announcement && styles.chatSystem, item.kind === 'win' && styles.chatWin]}
                  onPress={announcement ? undefined : () => lineOptions(item)}
                  onLongPress={announcement ? undefined : () => lineOptions(item)}
                  suppressHighlighting
                >
                  {announcement ? null : <Text style={styles.chatName}>{item.name || t('Someone')} </Text>}
                  {item.kind === 'bid' ? <Text style={styles.chatBid}>{chatText(item, currency)}</Text> : chatText(item, currency)}
                </Text>
              );
            }}
            showsVerticalScrollIndicator={false}
          />

          {/* Current item */}
          {lot && (
            <View style={styles.lotCard}>
              {lot.image_url ? <Image source={{ uri: lot.image_url }} style={styles.lotImage} /> : <View style={styles.lotImage} />}
              <View style={styles.lotInfo}>
                <Text style={styles.lotTitle} numberOfLines={1}>{lot.title}</Text>
                <Text style={styles.lotMeta} numberOfLines={1}>
                  {[sizeText(lot.size), tn(lot.bid_count, '{n} bid', '{n} bids')].filter(Boolean).join(' · ')}
                </Text>
                {lot.status === 'open' ? (
                  <Text style={styles.lotPrice}>
                    {formatMoney(lot.current_bid_cents ?? lot.starting_bid_cents, lot.currency)}
                    <Text style={styles.lotLeader}>
                      {lot.leader_id ? (leading ? `  ${t('You are winning')}` : `  ${lot.leader_name ?? ''}`) : `  ${t('Starting bid')}`}
                    </Text>
                  </Text>
                ) : (
                  <Text style={styles.lotResult}>
                    {lot.status === 'sold'
                      ? (lot.leader_id === userId
                        ? t('You won it for {price}!', { price: formatMoney(lot.current_bid_cents ?? 0, lot.currency) })
                        : t('Sold to {name} for {price}', { name: lot.leader_name ?? '', price: formatMoney(lot.current_bid_cents ?? 0, lot.currency) }))
                      : lot.status === 'unsold' ? t('No bids, still in the shop') : t('No longer available')}
                  </Text>
                )}
              </View>
              {lot.status === 'open' && (
                <View style={[styles.timer, secondsLeft <= 5 && styles.timerUrgent]}>
                  <Text style={styles.timerText}>{secondsLeft}s</Text>
                </View>
              )}
            </View>
          )}

          {/* Actions */}
          {!ended && (
            <View style={styles.actions}>
              <TextInput
                style={styles.chatInput}
                value={message}
                onChangeText={setMessage}
                placeholder={t('Say something…')}
                placeholderTextColor="rgba(255,255,255,0.7)"
                returnKeyType="send"
                onSubmitEditing={send}
                maxLength={200}
              />
              {isHost ? (
                <>
                  <TouchableOpacity style={styles.hostButton} onPress={() => setHostPanel(true)}>
                    <Ionicons name="list" size={18} color={Colors.white} />
                    <Text style={styles.bidText}>{tn(queued.length, '{n} item', '{n} items')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.endButton} onPress={endShow} disabled={ending}>
                    {ending ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.bidText}>{t('End')}</Text>}
                  </TouchableOpacity>
                </>
              ) : openLotNow ? (
                <>
                  <TouchableOpacity style={styles.moreBid} onPress={() => { setCustomAmount(''); setCustomVisible(true); }} disabled={bidding || leading}>
                    <Ionicons name="create-outline" size={18} color={Colors.white} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.bidButton, (bidding || leading) && styles.bidButtonOff]}
                    onPress={() => bid(nextBid)}
                    disabled={bidding || leading}
                  >
                    {bidding ? <ActivityIndicator color={Colors.white} /> : (
                      <Text style={styles.bidText}>{leading ? t('Winning') : t('Bid {amount}', { amount: formatMoney(nextBid, openLotNow.currency) })}</Text>
                    )}
                  </TouchableOpacity>
                </>
              ) : null}
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Custom bid */}
      <AppModal visible={customVisible} transparent animationType="fade" onRequestClose={() => setCustomVisible(false)}>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('Your bid')}</Text>
            <Text style={styles.modalNote}>{t('At least {amount}', { amount: formatMoney(nextBid, openLotNow?.currency) })}</Text>
            <TextInput
              style={styles.amountInput}
              value={customAmount}
              onChangeText={setCustomAmount}
              keyboardType="decimal-pad"
              placeholder={(nextBid / 100).toFixed(2)}
              autoFocus
            />
            <View style={styles.modalRow}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setCustomVisible(false)}>
                <Text style={styles.modalCancelText}>{t('Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirm} onPress={submitCustom} disabled={bidding}>
                <Text style={styles.bidText}>{t('Place bid')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </AppModal>

      {/* Host: items to auction */}
      <AppModal visible={hostPanel} transparent animationType="slide" onRequestClose={() => setHostPanel(false)}>
        <View style={styles.sheetBackdrop}>
          <SafeAreaView style={styles.sheet} edges={['bottom']}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{t('Up next')}</Text>
              <TouchableOpacity onPress={() => setHostPanel(false)}><Ionicons name="close" size={24} color={Colors.textPrimary} /></TouchableOpacity>
            </View>
            <Text style={styles.sheetNote}>{t('Countdown for each item')}</Text>
            <View style={styles.durationRow}>
              {DURATIONS.map((seconds) => (
                <TouchableOpacity key={seconds} style={[styles.durationChip, duration === seconds && styles.durationChipOn]} onPress={() => setDuration(seconds)}>
                  <Text style={[styles.durationText, duration === seconds && styles.durationTextOn]}>{seconds}s</Text>
                </TouchableOpacity>
              ))}
            </View>
            <FlatList
              data={queued}
              keyExtractor={(item) => item.id}
              ListEmptyComponent={<Text style={styles.sheetNote}>{t('Every item has been auctioned. End the show to charge the winners.')}</Text>}
              renderItem={({ item }) => (
                <View style={styles.queueRow}>
                  {item.image_url ? <Image source={{ uri: item.image_url }} style={styles.queueImage} /> : <View style={styles.queueImage} />}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.queueTitle} numberOfLines={1}>{item.title}</Text>
                    <Text style={styles.queueMeta}>{t('Starts at {price}', { price: formatMoney(item.starting_bid_cents, item.currency) })}</Text>
                  </View>
                  <TouchableOpacity style={[styles.startButton, !!openLotNow && styles.bidButtonOff]} onPress={() => startLot(item)} disabled={!!openLotNow}>
                    <Text style={styles.bidText}>{t('Start')}</Text>
                  </TouchableOpacity>
                </View>
              )}
            />
          </SafeAreaView>
        </View>
      </AppModal>

      {lot && tryOnKind && lot.image_url && (
        <TryOnSheet
          visible={tryOnVisible}
          onClose={() => setTryOnVisible(false)}
          garmentImage={lot.image_url}
          category={tryOnKind}
          piece={lot.category}
          title={lot.title}
        />
      )}
    </View>
  );
}

const glass = 'rgba(0,0,0,0.45)';

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  noVideo: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#111' },
  noVideoImage: { width: '80%', height: '50%', opacity: 0.5 },
  noVideoText: { color: Colors.white, marginTop: Spacing.md, textAlign: 'center', paddingHorizontal: Spacing.xl },
  overlay: { ...StyleSheet.absoluteFillObject },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: Spacing.sm },
  hostChip: { flexDirection: 'row', alignItems: 'center', backgroundColor: glass, borderRadius: BorderRadius.pill, paddingVertical: 4, paddingLeft: 4, paddingRight: Spacing.md, flexShrink: 1, gap: Spacing.sm },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  avatarEmpty: { backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  hostName: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.sm },
  showTitle: { color: Colors.white, opacity: 0.85, fontSize: Typography.fontSize.xs },
  liveBadge: { backgroundColor: '#E53935', borderRadius: BorderRadius.sm, paddingHorizontal: 8, paddingVertical: 3 },
  liveText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.xs, letterSpacing: 0.5 },
  more: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  close: { marginLeft: 'auto', width: 36, height: 36, borderRadius: 18, backgroundColor: glass, alignItems: 'center', justifyContent: 'center' },
  tryOn: { alignSelf: 'flex-end', marginRight: Spacing.md, marginBottom: Spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.purple, borderRadius: BorderRadius.pill, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  tryOnText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.sm },
  chat: { maxHeight: 180, flexGrow: 0, paddingHorizontal: Spacing.md },
  chatLine: { color: Colors.white, fontSize: Typography.fontSize.sm, marginBottom: 4, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  chatName: { fontWeight: '700', color: Colors.white },
  chatBid: { color: '#FFD54F', fontWeight: '700' },
  chatSystem: { opacity: 0.85, fontStyle: 'italic' },
  chatWin: { color: '#A5D6A7', fontWeight: '700' },
  lotCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: Spacing.md, marginTop: Spacing.sm, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, padding: Spacing.sm, gap: Spacing.sm },
  lotImage: { width: 56, height: 56, borderRadius: BorderRadius.sm, backgroundColor: Colors.cream },
  lotInfo: { flex: 1 },
  lotTitle: { fontWeight: '700', color: Colors.textPrimary, fontSize: Typography.fontSize.base },
  lotMeta: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 2 },
  lotPrice: { color: Colors.textPrimary, fontWeight: '800', fontSize: Typography.fontSize.md, marginTop: 2 },
  lotLeader: { color: Colors.textSecondary, fontWeight: '600', fontSize: Typography.fontSize.xs },
  lotResult: { color: Colors.green, fontWeight: '700', fontSize: Typography.fontSize.sm, marginTop: 2 },
  timer: { minWidth: 52, height: 52, borderRadius: 26, backgroundColor: Colors.black, alignItems: 'center', justifyContent: 'center' },
  timerUrgent: { backgroundColor: '#E53935' },
  timerText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.md },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  chatInput: { flex: 1, height: 44, borderRadius: 22, backgroundColor: glass, color: Colors.white, paddingHorizontal: Spacing.base, fontSize: Typography.fontSize.sm },
  bidButton: { height: 44, borderRadius: 22, backgroundColor: Colors.primary, paddingHorizontal: Spacing.lg, alignItems: 'center', justifyContent: 'center', minWidth: 120 },
  bidButtonOff: { opacity: 0.6 },
  bidText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.base },
  moreBid: { width: 44, height: 44, borderRadius: 22, backgroundColor: glass, alignItems: 'center', justifyContent: 'center' },
  hostButton: { height: 44, borderRadius: 22, backgroundColor: Colors.primary, paddingHorizontal: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: 6 },
  endButton: { height: 44, borderRadius: 22, backgroundColor: '#E53935', paddingHorizontal: Spacing.md, alignItems: 'center', justifyContent: 'center', minWidth: 60 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: Spacing.xl },
  modalCard: { backgroundColor: Colors.white, borderRadius: BorderRadius.lg, padding: Spacing.lg },
  modalTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700', color: Colors.textPrimary },
  modalNote: { color: Colors.textSecondary, marginTop: 4 },
  amountInput: { borderWidth: 1, borderColor: Colors.cardBorder, borderRadius: BorderRadius.md, padding: Spacing.md, fontSize: Typography.fontSize.xl, marginTop: Spacing.md, color: Colors.textPrimary },
  modalRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg },
  modalCancel: { flex: 1, height: 46, borderRadius: 23, borderWidth: 1, borderColor: Colors.cardBorder, alignItems: 'center', justifyContent: 'center' },
  modalCancelText: { color: Colors.textPrimary, fontWeight: '700' },
  modalConfirm: { flex: 1, height: 46, borderRadius: 23, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.white, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg, maxHeight: '70%' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700', color: Colors.textPrimary },
  sheetNote: { color: Colors.textSecondary, marginTop: Spacing.sm },
  durationRow: { flexDirection: 'row', gap: Spacing.sm, marginVertical: Spacing.md },
  durationChip: { paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder },
  durationChipOn: { backgroundColor: Colors.black, borderColor: Colors.black },
  durationText: { color: Colors.textPrimary, fontWeight: '700' },
  durationTextOn: { color: Colors.white },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.cardBorder },
  queueImage: { width: 48, height: 48, borderRadius: BorderRadius.sm, backgroundColor: Colors.cream },
  queueTitle: { fontWeight: '700', color: Colors.textPrimary },
  queueMeta: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 2 },
  startButton: { height: 38, borderRadius: 19, backgroundColor: Colors.primary, paddingHorizontal: Spacing.base, alignItems: 'center', justifyContent: 'center' },
});
