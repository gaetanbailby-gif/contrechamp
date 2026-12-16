import { useCallback, useEffect, useRef, useState } from 'react';

/** Référence toujours à jour vers une valeur (callbacks du parent). */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * État « extrait terminé » : `fire()` appelle onEnded une seule fois jusqu'au
 * prochain `reset()` (relecture).
 */
export function useEndOnce(onEnded: (() => void) | undefined) {
  const onEndedRef = useLatest(onEnded);
  const endedRef = useRef(false);
  const [ended, setEnded] = useState(false);

  const fire = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    setEnded(true);
    onEndedRef.current?.();
  }, [onEndedRef]);

  const reset = useCallback(() => {
    endedRef.current = false;
    setEnded(false);
  }, []);

  return { ended, endedRef, fire, reset };
}
