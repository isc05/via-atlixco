import * as turf from '@turf/turf';
import type {
  Feature,
  FeatureCollection,
  LineString,
  MultiLineString,
  Point,
} from 'geojson';

export type StreetFeature = Feature<LineString | MultiLineString>;

export interface SelectedStreetLocation {
  streetName: string;
  latitude: number;
  longitude: number;
  limitStreetA?: string;
  limitStreetB?: string;
}

type FeatureBounds = [number, number, number, number];

const featureBounds = new WeakMap<StreetFeature, FeatureBounds>();

export function getStreetFeatures(
  collection: FeatureCollection
): StreetFeature[] {
  return collection.features.filter(
    (feature): feature is StreetFeature =>
      feature.geometry?.type === 'LineString' ||
      feature.geometry?.type === 'MultiLineString'
  );
}

function getStreetNameCandidates(feature: StreetFeature): string[] {
  const rawName = feature.properties?.name;
  const candidates = Array.isArray(rawName) ? rawName : [rawName];
  return Array.from(
    new Set(
      candidates
        .filter(
          (candidate): candidate is string =>
            typeof candidate === 'string' && candidate.trim().length > 0
        )
        .map((candidate) => candidate.trim())
    )
  );
}

export function getStreetName(feature: StreetFeature): string | null {
  return getStreetNameCandidates(feature)[0] ?? null;
}

export function getStreetNames(features: StreetFeature[]): string[] {
  return Array.from(
    new Set(
      features
        .flatMap(getStreetNameCandidates)
    )
  ).sort((left, right) => left.localeCompare(right, 'es-MX'));
}

function getFeatureBounds(feature: StreetFeature): FeatureBounds {
  const cachedBounds = featureBounds.get(feature);
  if (cachedBounds) return cachedBounds;

  const bounds = turf.bbox(feature) as FeatureBounds;
  featureBounds.set(feature, bounds);
  return bounds;
}

function boundsOverlap(first: FeatureBounds, second: FeatureBounds): boolean {
  return (
    first[0] <= second[2] &&
    first[2] >= second[0] &&
    first[1] <= second[3] &&
    first[3] >= second[1]
  );
}

function findStreetLimits(
  features: StreetFeature[],
  mainFeature: StreetFeature,
  streetName: string,
  point: Feature<Point>
): Pick<SelectedStreetLocation, 'limitStreetA' | 'limitStreetB'> {
  const mainBounds = getFeatureBounds(mainFeature);
  const positionOnStreet = turf.nearestPointOnLine(mainFeature, point, {
    units: 'meters',
  }).properties?.location;

  if (typeof positionOnStreet !== 'number') return {};

  let previousIntersection: { position: number; streetName: string } | null =
    null;
  let nextIntersection: { position: number; streetName: string } | null = null;
  const mainNames = new Set(
    getStreetNameCandidates(mainFeature).map((name) =>
      name.toLocaleLowerCase()
    )
  );
  mainNames.add(streetName.toLocaleLowerCase());

  for (const crossingFeature of features) {
    if (
      crossingFeature === mainFeature ||
      !boundsOverlap(mainBounds, getFeatureBounds(crossingFeature))
    ) {
      continue;
    }

    const crossingNames = getStreetNameCandidates(crossingFeature).filter(
      (name) => !mainNames.has(name.toLocaleLowerCase())
    );
    if (crossingNames.length === 0) continue;

    const intersections = turf.lineIntersect(mainFeature, crossingFeature);
    for (const intersection of intersections.features) {
      const position = turf.nearestPointOnLine(mainFeature, intersection, {
        units: 'meters',
      }).properties?.location;
      if (typeof position !== 'number') continue;

      const difference = position - positionOnStreet;
      const intersectionName = crossingNames[0];
      if (
        difference < 0 &&
        (!previousIntersection ||
          position > previousIntersection.position)
      ) {
        previousIntersection = { position, streetName: intersectionName };
      } else if (
        difference > 0 &&
        (!nextIntersection || position < nextIntersection.position)
      ) {
        nextIntersection = { position, streetName: intersectionName };
      }
    }
  }

  return {
    limitStreetA: previousIntersection?.streetName,
    limitStreetB: nextIntersection?.streetName,
  };
}

function getCenterPoint(feature: StreetFeature): [number, number] | null {
  const lines: Feature<LineString>[] =
    feature.geometry.type === 'LineString'
      ? [turf.lineString(feature.geometry.coordinates)]
      : feature.geometry.coordinates.map((coordinates) =>
          turf.lineString(coordinates)
        );

  const longestLine = lines.reduce<Feature<LineString> | null>(
    (longest, line) => {
      if (!longest) return line;
      return turf.length(line, { units: 'meters' }) >
        turf.length(longest, { units: 'meters' })
        ? line
        : longest;
    },
    null
  );

  if (!longestLine) return null;

  const lineLength = turf.length(longestLine, { units: 'meters' });
  const midpoint = turf.along(longestLine, lineLength / 2, {
    units: 'meters',
  });
  return midpoint.geometry.coordinates as [number, number];
}

export function findStreetByName(
  features: StreetFeature[],
  streetName: string
): SelectedStreetLocation | null {
  const matchingFeatures = features.filter(
    (feature) =>
      getStreetNameCandidates(feature).some(
        (name) => name.toLocaleLowerCase() === streetName.toLocaleLowerCase()
      )
  );
  const feature = matchingFeatures.reduce<StreetFeature | null>(
    (longest, current) => {
      if (!longest) return current;
      const currentLength =
        typeof current.properties?.length === 'number'
          ? current.properties.length
          : turf.length(current, { units: 'meters' });
      const longestLength =
        typeof longest.properties?.length === 'number'
          ? longest.properties.length
          : turf.length(longest, { units: 'meters' });
      return currentLength > longestLength ? current : longest;
    },
    null
  );

  if (!feature) return null;

  const coordinates = getCenterPoint(feature);
  const name =
    getStreetNameCandidates(feature).find(
      (candidate) => candidate.toLocaleLowerCase() === streetName.toLocaleLowerCase()
    ) ?? getStreetName(feature);
  if (!coordinates || !name) return null;

  return {
    streetName: name,
    longitude: coordinates[0],
    latitude: coordinates[1],
    ...findStreetLimits(
      features,
      feature,
      name,
      turf.point(coordinates)
    ),
  };
}

export function findNearestStreet(
  features: StreetFeature[],
  latitude: number,
  longitude: number,
  maximumDistanceMeters = 30
): SelectedStreetLocation | null {
  const point = turf.point([longitude, latitude]);
  let nearest: SelectedStreetLocation | null = null;
  let nearestDistance = Infinity;
  let nearestFeature: StreetFeature | null = null;

  for (const feature of features) {
    const streetName = getStreetName(feature);
    if (!streetName) continue;

    const snappedPoint = turf.nearestPointOnLine(feature, point, {
      units: 'meters',
    });
    const distance = snappedPoint.properties?.dist ?? Infinity;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = {
        streetName,
        longitude: snappedPoint.geometry.coordinates[0],
        latitude: snappedPoint.geometry.coordinates[1],
      };
      nearestFeature = feature;
    }
  }

  if (
    nearestDistance > maximumDistanceMeters ||
    !nearest ||
    !nearestFeature
  ) {
    return null;
  }

  return {
    ...nearest,
    ...findStreetLimits(
      features,
      nearestFeature,
      nearest.streetName,
      turf.point([nearest.longitude, nearest.latitude])
    ),
  };
}

export function findStreetFeatureAtLocation(
  features: StreetFeature[],
  location: SelectedStreetLocation
): StreetFeature | null {
  const expectedName = location.streetName.toLocaleLowerCase();
  const point = turf.point([location.longitude, location.latitude]);
  let nearestFeature: StreetFeature | null = null;
  let nearestLine: Feature<LineString> | null = null;
  let nearestDistance = Infinity;

  for (const feature of features) {
    if (
      !getStreetNameCandidates(feature).some(
        (name) => name.toLocaleLowerCase() === expectedName
      )
    ) {
      continue;
    }

    const lines =
      feature.geometry.type === 'LineString'
        ? [turf.lineString(feature.geometry.coordinates, feature.properties)]
        : feature.geometry.coordinates.map((coordinates) =>
            turf.lineString(coordinates, feature.properties)
          );
    for (const line of lines) {
      const snappedPoint = turf.nearestPointOnLine(line, point, {
        units: 'meters',
      });
      const distance = snappedPoint.properties?.dist ?? Infinity;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestFeature = feature;
        nearestLine = line;
      }
    }
  }

  if (!nearestFeature || !nearestLine) return null;

  const limitNames = new Set(
    [location.limitStreetA, location.limitStreetB]
      .filter((name): name is string => Boolean(name?.trim()))
      .map((name) => name.toLocaleLowerCase())
  );
  if (limitNames.size === 0) return nearestFeature;

  const positionOnStreet = turf.nearestPointOnLine(nearestLine, point, {
    units: 'meters',
  }).properties?.location;
  if (typeof positionOnStreet !== 'number') return nearestFeature;

  const nearestLineBounds = turf.bbox(nearestLine) as FeatureBounds;
  let previousIntersection: { position: number } | null = null;
  let nextIntersection: { position: number } | null = null;
  for (const crossingFeature of features) {
    if (
      crossingFeature === nearestFeature ||
      !getStreetNameCandidates(crossingFeature).some((name) =>
        limitNames.has(name.toLocaleLowerCase())
      ) ||
      !boundsOverlap(nearestLineBounds, getFeatureBounds(crossingFeature))
    ) {
      continue;
    }

    for (const intersection of turf.lineIntersect(nearestLine, crossingFeature)
      .features) {
      const position = turf.nearestPointOnLine(nearestLine, intersection, {
        units: 'meters',
      }).properties?.location;
      if (typeof position !== 'number') continue;

      if (
        position < positionOnStreet &&
        (!previousIntersection || position > previousIntersection.position)
      ) {
        previousIntersection = { position };
      } else if (
        position > positionOnStreet &&
        (!nextIntersection || position < nextIntersection.position)
      ) {
        nextIntersection = { position };
      }
    }
  }

  if (!previousIntersection || !nextIntersection) return nearestFeature;

  const segment = turf.lineSliceAlong(
    nearestLine,
    previousIntersection.position,
    nextIntersection.position,
    { units: 'meters' }
  );
  return {
    ...segment,
    id: nearestFeature.id,
    properties: nearestFeature.properties,
  };
}
