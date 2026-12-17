// Live video for ModTok Live, powered by LiveKit (https://livekit.io).
// The host's phone broadcasts its camera and microphone; viewers only watch and listen.
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AudioSession, LiveKitRoom, VideoTrack, isTrackReference, registerGlobals, useTracks } from '@livekit/react-native';
import { Track } from 'livekit-client';
import { t } from '../i18n';

let globalsReady = false;
/** LiveKit's WebRTC setup. Called once, the first time a show opens. */
export function prepareLiveVideo() {
  if (globalsReady) return;
  registerGlobals();
  globalsReady = true;
}

function Stage({ isHost }: { isHost: boolean }) {
  const tracks = useTracks([Track.Source.Camera]);
  // The host sees their own camera; viewers see the host's.
  const track = tracks.find((ref) => isTrackReference(ref) && (isHost ? ref.participant.isLocal : !ref.participant.isLocal));
  if (!track || !isTrackReference(track)) {
    return (
      <View style={styles.waiting}>
        <Text style={styles.waitingText}>{isHost ? t('Starting your camera…') : t('Waiting for the video…')}</Text>
      </View>
    );
  }
  return <VideoTrack trackRef={track} style={StyleSheet.absoluteFillObject} objectFit="cover" mirror={isHost} />;
}

export default function LiveVideo({ url, token, isHost, onError }: {
  url: string;
  token: string;
  isHost: boolean;
  onError?: (error: Error) => void;
}) {
  useEffect(() => {
    AudioSession.startAudioSession().catch(() => undefined);
    return () => {
      AudioSession.stopAudioSession().catch(() => undefined);
    };
  }, []);

  return (
    <LiveKitRoom
      serverUrl={url}
      token={token}
      connect
      audio={isHost}
      video={isHost ? { facingMode: 'user' } : false}
      options={{ adaptiveStream: { pixelDensity: 'screen' } }}
      onError={onError}
    >
      <Stage isHost={isHost} />
    </LiveKitRoom>
  );
}

const styles = StyleSheet.create({
  waiting: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#111' },
  waitingText: { color: '#fff', opacity: 0.8 },
});
