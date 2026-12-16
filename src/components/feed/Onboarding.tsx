import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';

import { Button, type IconName } from '@/components/ui';
import { colors, radius, space, type } from '@/theme/tokens';

interface Step {
  icon: IconName;
  text: string;
  motion: 'vertical' | 'horizontal' | 'none';
}

export const ONBOARDING_STEPS: readonly Step[] = [
  { icon: 'arrow-up', text: 'Glissez vers le haut : idée suivante', motion: 'vertical' },
  {
    icon: 'swap-horizontal',
    text: 'Glissez sur le côté : la même question, vue par les autres candidats',
    motion: 'horizontal',
  },
  {
    icon: 'shield-checkmark-outline',
    text: 'Aucun algorithme : l’ordre est équitable et expliqué dans Transparence.',
    motion: 'none',
  },
];

export interface OnboardingProps {
  onDone(): void;
}

/** Repères de première ouverture (3 étapes courtes), par-dessus le fil. */
export function Onboarding({ onDone }: OnboardingProps) {
  const [step, setStep] = useState(0);
  const [anim] = useState(() => new Animated.Value(0));
  const current = ONBOARDING_STEPS[step];
  const last = step === ONBOARDING_STEPS.length - 1;

  useEffect(() => {
    anim.setValue(0);
    if (current.motion === 'none') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
        Animated.timing(anim, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
        Animated.delay(250),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim, current.motion]);

  const shift = anim.interpolate({ inputRange: [0, 1], outputRange: [0, current.motion === 'vertical' ? -18 : 18] });
  const transform =
    current.motion === 'vertical'
      ? [{ translateY: shift }]
      : current.motion === 'horizontal'
        ? [{ translateX: Animated.subtract(shift, 9) }]
        : [];

  return (
    <View style={styles.backdrop} accessibilityViewIsModal>
      <View style={styles.content}>
        <Text style={styles.kicker}>{`${step + 1} / ${ONBOARDING_STEPS.length}`}</Text>
        <View style={styles.iconRing}>
          <Animated.View style={{ transform }}>
            <Ionicons name={current.icon} size={40} color={colors.text} />
          </Animated.View>
        </View>
        <Text style={styles.text} accessibilityRole="header" accessibilityLiveRegion="polite">
          {current.text}
        </Text>
        {Platform.OS === 'web' && current.motion !== 'none' ? (
          <Text style={styles.hint}>Au clavier : flèches haut, bas, gauche et droite.</Text>
        ) : null}
        <View style={styles.dots}>
          {ONBOARDING_STEPS.map((s, i) => (
            <View key={s.text} style={[styles.dot, i === step && styles.dotActive]} />
          ))}
        </View>
        <View style={styles.actions}>
          <Button
            label={last ? 'Commencer' : 'Suivant'}
            onPress={() => (last ? onDone() : setStep(step + 1))}
            fullWidth
          />
          {last ? null : <Button label="Passer" variant="ghost" onPress={onDone} fullWidth />}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(5,5,7,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xxl,
  },
  content: { width: '100%', maxWidth: 340, alignItems: 'center' },
  kicker: { ...type.micro, color: colors.textFaint, letterSpacing: 1.2, marginBottom: space.xl },
  iconRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xl,
  },
  text: { ...type.title, color: colors.text, textAlign: 'center', minHeight: 81 },
  hint: { ...type.caption, color: colors.textDim, textAlign: 'center', marginTop: space.sm },
  dots: { flexDirection: 'row', gap: space.xs + 2, marginTop: space.xl },
  dot: { width: 6, height: 6, borderRadius: radius.pill, backgroundColor: colors.borderStrong },
  dotActive: { width: 18, backgroundColor: colors.text },
  actions: { alignSelf: 'stretch', gap: space.xs, marginTop: space.xl },
});
