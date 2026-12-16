import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { AccountRequired } from '../components/AccountRequired';
import { t } from '../i18n';

export default function CreateAccountScreen() {
  const navigation = useNavigation<any>();
  return (
    <AccountRequired
      icon="sparkles-outline"
      title={t('Create your free account')}
      message={t('Keep your wardrobe safe, and buy, sell and share looks with the ModTok community.')}
      onDone={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
    />
  );
}
