export const MAX_GPS_ACCURACY_METERS = 50;

const GPS_ACQUISITION_TIMEOUT_MS = 20000;

export function getAccurateCurrentPosition(): Promise<GeolocationPosition> {
  if (typeof window === 'undefined' || !window.isSecureContext) {
    return Promise.reject(
      new Error('La ubicación requiere HTTPS o probar desde localhost (conexión segura).')
    );
  }

  if (!('geolocation' in navigator)) {
    return Promise.reject(new Error('Tu navegador no soporta geolocalización GPS.'));
  }

  return new Promise((resolve, reject) => {
    let bestPosition: GeolocationPosition | null = null;
    let watchId: number | null = null;
    let timeoutId: number | null = null;
    let completed = false;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
      }
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };

    const finish = (result: { position: GeolocationPosition } | { error: Error }) => {
      if (completed) return;
      completed = true;
      cleanup();

      if ('position' in result) {
        resolve(result.position);
      } else {
        reject(result.error);
      }
    };

    timeoutId = window.setTimeout(() => {
      const accuracy = bestPosition?.coords.accuracy;
      finish({
        error: new Error(
          accuracy === undefined
            ? 'No se obtuvo una ubicación GPS. Revisa el permiso de ubicación e intenta de nuevo.'
            : `La precisión GPS es de aproximadamente ${Math.ceil(accuracy)} m; se requieren ${MAX_GPS_ACCURACY_METERS} m o menos. Muévete a un espacio abierto e intenta de nuevo.`
        ),
      });
    }, GPS_ACQUISITION_TIMEOUT_MS);

    try {
      watchId = navigator.geolocation.watchPosition(
        (position) => {
          if (
            !bestPosition ||
            position.coords.accuracy < bestPosition.coords.accuracy
          ) {
            bestPosition = position;
          }

          if (position.coords.accuracy <= MAX_GPS_ACCURACY_METERS) {
            finish({ position });
          }
        },
        (error) => {
          const accuracy = bestPosition?.coords.accuracy;
          const message =
            accuracy !== undefined && accuracy > MAX_GPS_ACCURACY_METERS
              ? `La precisión GPS es de aproximadamente ${Math.ceil(accuracy)} m; se requieren ${MAX_GPS_ACCURACY_METERS} m o menos. Muévete a un espacio abierto e intenta de nuevo.`
              : error.code === 1
                ? 'Activa el permiso de ubicación GPS para continuar.'
                : 'No se pudo obtener una ubicación GPS. Revisa la señal e intenta de nuevo.';
          finish({ error: new Error(message) });
        },
        {
          enableHighAccuracy: true,
          timeout: GPS_ACQUISITION_TIMEOUT_MS,
          maximumAge: 0,
        }
      );
    } catch (error) {
      finish({
        error:
          error instanceof Error
            ? error
            : new Error('No se pudo iniciar la geolocalización GPS.'),
      });
    }
  });
}
