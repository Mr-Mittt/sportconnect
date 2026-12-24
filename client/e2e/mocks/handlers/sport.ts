import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type {
  ResolvedSportAttributeDefinition,
  ResolvedSportAttributeDefinitionType,
  ResolvedSportAttributeField,
  ResolvedSportAttributeGroup,
  ResolvedSportAttributeOption,
  ResolvedSportAttributeSchema,
  SportAttributeField,
  SportAttributeGroup,
  SportAttributeOption,
  SportAttributeSchema,
  SportResponse,
  SessionAttributeSchema,
  UserSportProfileResponse,
} from '../../../src/shared/types/sport.ts';
import { mockResultSchemas, mockSportProfiles, mockUser } from '../fixtures.ts';
import { getOverrides } from '../overrides.ts';
import { createSessionStore, sessionIdFromRequest } from '../sessionStore.ts';

function apiResponse<T>(data: T, message = 'Success'): ApiResponse<T> {
  return { success: true, message, data, timestamp: new Date().toISOString() };
}

function apiError(
  message: string,
  errorCode?: string,
  errorParams?: Record<string, unknown>,
): ApiResponse<null> {
  return { success: false, message, data: null, timestamp: new Date().toISOString(), errorCode, errorParams };
}

function requireAuth(request: Request): Response | null {
  if (!request.headers.get('Authorization')) {
    return HttpResponse.json(apiError('Unauthorized'), { status: 401 });
  }
  return null;
}

// SPORT-3: real shape of `SportResponse` — this catalog is now the client's
// actual source of truth for "which sports exist" (`useSportCatalog()`),
// not just a placeholder for a future add-sport flow. Matches the real
// backend's post-A6 state exactly: every seeded sport except Badminton and
// Pickleball is deactivated, so `GET /api/sports` (active-only) returns just
// these 2. Ids match `V003__create_sports_tables.sql`'s INSERT order.
const mockSportCatalog = [
  { id: 1, name: 'Badminton', category: null, iconUrl: '/images/sports/badminton.png', isActive: true },
  { id: 3, name: 'Pickleball', category: null, iconUrl: '/images/sports/pickleball.png', isActive: true },
];

// ADMIN-2: the admin-only `GET /api/sports/all` returns every sport, deactivated ones
// included — the full `SportResponse` shape, not the trimmed rows above. Tennis is
// deliberately inactive: it is what exercises the "A9's GET 404s for an inactive sport, so
// don't fire it" branch the detail panel gates on.
function adminSportRow(
  id: number,
  name: string,
  isActive: boolean,
  overrides: Partial<SportResponse> = {},
): SportResponse {
  return {
    id,
    name,
    description: null,
    category: 'Racket',
    iconUrl: `/images/sports/${name.toLowerCase()}.png`,
    minPlayers: 2,
    maxPlayers: 4,
    isActive,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function defaultAdminSportCatalog(): SportResponse[] {
  return [
    adminSportRow(1, 'Badminton', true, { statisticsEnabled: true }),
    adminSportRow(3, 'Pickleball', true, { statisticsEnabled: false }),
    adminSportRow(4, 'Tennis', false, { statisticsEnabled: true }),
  ];
}

// Schema v3 document shape (A19 — nested `groups`, no `order`; A12/A13 registry + localized
// labels unchanged). Only Badminton starts with one — Pickleball exercises the "sport has no
// schema yet, GET returns data: null" branch. The `gear` group carries a loose `racketBrand`
// attribute, a nested `rackets` sub-group, and a `DEFINITION_LIST` attribute (`ownedRackets`,
// CLIENT-SESSION-19 — exercises the `DefinitionListField` add-via-modal path end to end), so a
// GET exercises real recursion plus the `definitions` registry.
function defaultAttributeSchemas(): Record<number, SportAttributeSchema | null> {
  return {
    1: {
      defaultLocale: 'en',
      definitions: [
        {
          name: 'Racket',
          fields: [
            { key: 'model', label: { en: 'Model' }, type: 'STRING', isRequired: true },
            {
              key: 'weight',
              label: { en: 'Weight (g)' },
              type: 'NUMBER',
              isRequired: false,
              min: 50,
              max: 500,
            },
          ],
        },
      ],
      groups: [
        {
          key: 'gear',
          label: { en: 'Gear' },
          isAvailable: true,
          attributes: [
            {
              key: 'racketBrand',
              label: { en: 'Racket brand' },
              type: 'STRING',
              isAvailable: true,
            },
            {
              key: 'ownedRackets',
              label: { en: 'Rackets you own' },
              type: 'DEFINITION_LIST',
              isAvailable: true,
              definitionRef: 'Racket',
            },
          ],
          groups: [
            {
              key: 'rackets',
              label: { en: 'Rackets' },
              isAvailable: true,
              attributes: [
                {
                  key: 'stringTension',
                  label: { en: 'String tension (lbs)' },
                  type: 'NUMBER',
                  isAvailable: true,
                  min: 15,
                  max: 35,
                },
              ],
            },
          ],
        },
      ],
    },
    3: null,
  };
}

/**
 * CLIENT-SESSION-15 / A17 + CLIENT-SESSION-17 / A23: the *session* attribute schema per sport,
 * served already resolved (matches what `useSessionAttributeSchema` consumes). Badminton (1) has
 * two `#ref` nodes — `racketModel` (`cardinality: LIST`, multi-select from the creator's profile
 * `gear/racketModels`, which the fixture stocks with two entries) and `racketBrand`
 * (`cardinality: SINGLE`, from `gear/racketBrand`, which the fixture leaves empty → the
 * "Other… only" state) — plus one "own" node with a `defaultValue`. Pickleball (3) exercises the
 * "no session schema -> section hidden" branch.
 */
function defaultSessionAttributeSchemas(): Record<number, ResolvedSportAttributeSchema | null> {
  return {
    1: {
      groups: [
        {
          key: 'match',
          label: 'Match details',
          isAvailable: true,
          attributes: [
            {
              key: 'racketModel',
              label: 'Racket models you might bring',
              type: 'STRING',
              isAvailable: true,
              cardinality: 'LIST',
              prefillable: true,
              prefillKey: 'gear/racketModels',
            },
            {
              key: 'racketBrand',
              label: 'Racket brand',
              type: 'STRING',
              isAvailable: true,
              cardinality: 'SINGLE',
              prefillable: true,
              prefillKey: 'gear/racketBrand',
            },
            {
              key: 'format',
              label: 'Format',
              type: 'STRING',
              isAvailable: true,
              defaultValue: 'Doubles',
            },
          ],
        },
      ],
    },
    3: null,
  };
}

/**
 * ADMIN-5 / A17: the *raw* admin session attribute schema per sport — the multi-locale document
 * exactly as stored, `#ref` nodes not expanded (unlike `defaultSessionAttributeSchemas()` above,
 * which is the member-facing *resolved* shape `useSessionAttributeSchema` consumes). Badminton (1)
 * carries one `#ref` node pointing at its profile schema's `gear/racketBrand`, plus one own
 * `ENUM` node. Pickleball (3) has none. Served by the admin `GET /api/sports/all/{id}/...`.
 */
function defaultSessionAttributeSchemasRaw(): Record<number, SessionAttributeSchema | null> {
  return {
    1: {
      defaultLocale: 'en',
      groups: [
        {
          key: 'match',
          label: { en: 'Match details' },
          isAvailable: true,
          attributes: [
            // A23/D9: a raw `#ref` node now carries an explicit `key` + `cardinality`.
            { '#ref': 'gear/racketModels', key: 'racketModel', cardinality: 'LIST' },
            { '#ref': 'gear/racketBrand', key: 'racketBrand', cardinality: 'SINGLE' },
            {
              key: 'format',
              label: { en: 'Format' },
              type: 'ENUM',
              isAvailable: true,
              options: [
                { value: 'singles', label: { en: 'Singles' } },
                { value: 'doubles', label: { en: 'Doubles' } },
              ],
              defaultValue: 'doubles',
            },
          ],
        },
      ],
    },
    3: null,
  };
}

/** Mimics `SportAttributeSchemaLabelResolver` (A13) — the real backend resolves every
 * locale-map label to one string on the member-facing GET, never on the admin GET. Locale
 * resolution itself isn't exercised here (no test asserts non-English output); this always
 * resolves to the document's own `defaultLocale`, same as a caller with no matching
 * `Accept-Language`. */
function resolveLabel(label: Record<string, string>, defaultLocale: string): string {
  return label[defaultLocale] ?? Object.values(label)[0] ?? '';
}

function resolveOption(
  option: SportAttributeOption,
  defaultLocale: string,
): ResolvedSportAttributeOption {
  return { value: option.value, label: resolveLabel(option.label, defaultLocale) };
}

function resolveField(field: SportAttributeField, defaultLocale: string): ResolvedSportAttributeField {
  // The resolver mirrors every field through flat (like the real backend's flattened
  // `ResolvedAttributeNode`); the client narrows it into the `ResolvedSportAttributeField` union
  // on `type`, so cast rather than satisfy every arm's required fields here.
  return {
    key: field.key,
    label: resolveLabel(field.label, defaultLocale),
    type: field.type,
    options: field.options?.map((option) => resolveOption(option, defaultLocale)),
    definitionRef: field.definitionRef,
    isRequired: field.isRequired,
    // SPORT-9/A16: min/max only meaningful on NUMBER, mirrored through unchanged otherwise.
    min: field.min,
    max: field.max,
  } as unknown as ResolvedSportAttributeField;
}

// A19/v3: recurse the nested `groups` tree; display order is array position, so no `order`.
function resolveGroup(
  group: SportAttributeGroup,
  defaultLocale: string,
): ResolvedSportAttributeGroup {
  return {
    key: group.key,
    label: resolveLabel(group.label, defaultLocale),
    isAvailable: group.isAvailable,
    attributes: group.attributes.map(
      (attribute) =>
        ({
          key: attribute.key,
          label: resolveLabel(attribute.label, defaultLocale),
          type: attribute.type,
          options: attribute.options?.map((option) => resolveOption(option, defaultLocale)),
          isAvailable: attribute.isAvailable,
          defaultValue: attribute.defaultValue,
          definitionRef: attribute.definitionRef,
          searchScope: attribute.searchScope,
          // SPORT-9/A16: min/max only meaningful on NUMBER, mirrored through unchanged otherwise.
          min: attribute.min,
          max: attribute.max,
        }) as unknown as ResolvedSportAttributeDefinition,
    ),
    groups: group.groups?.map((subGroup) => resolveGroup(subGroup, defaultLocale)),
  };
}

function resolveAttributeSchema(schema: SportAttributeSchema): ResolvedSportAttributeSchema {
  const { defaultLocale } = schema;
  const definitions: ResolvedSportAttributeDefinitionType[] | undefined = schema.definitions?.map(
    (definitionType) => ({
      name: definitionType.name,
      fields: definitionType.fields.map((field) => resolveField(field, defaultLocale)),
    }),
  );
  const groups: ResolvedSportAttributeGroup[] = schema.groups.map((group) =>
    resolveGroup(group, defaultLocale),
  );
  return { definitions, groups };
}

interface SportSession {
  userSportProfilesState: UserSportProfileResponse[];
  nextProfileId: number;
  /** ADMIN-2: stateful so a PUT actually shows up on the next GET, same reasoning as
   * userSportProfilesState below. */
  adminSportCatalogState: SportResponse[];
  attributeSchemaState: Record<number, SportAttributeSchema | null>;
  /** ADMIN-5: raw admin session schema per sport, stateful so a PUT shows on the next GET. */
  sessionAttributeSchemaState: Record<number, SessionAttributeSchema | null>;
  /** SPORT-18: the result (record) schema per sport, stateful so an admin PUT shows on the next GET (member read too). */
  resultSchemaState: Record<number, Record<string, unknown> | null>;
}

// Stateful, same reasoning as groups.ts's userGroupsState — a profile
// created via POST /sports/profiles must actually appear on the next GET
// /sports/profiles, since useAddSportProfile's own optimistic cache write
// would otherwise be clobbered by the mutation's background
// invalidate+refetch if this were a fixed responder.
function defaultSportSession(): SportSession {
  return {
    userSportProfilesState: mockSportProfiles,
    nextProfileId: 100,
    adminSportCatalogState: defaultAdminSportCatalog(),
    attributeSchemaState: defaultAttributeSchemas(),
    sessionAttributeSchemaState: defaultSessionAttributeSchemasRaw(),
    resultSchemaState: { ...mockResultSchemas },
  };
}

// MSW-1: session-keyed, same reasoning as feed.ts's feedSessions.
const sportSessions = createSessionStore(defaultSportSession);

export const sportHandlers: HttpHandler[] = [
  // SPORT-20 / backend A26: how many profiles the sport has in the region (deactivated included). Fixed numbers per
  // sport id so a test can tell the sports apart; unknown sport or region answers 0 like the real endpoint.
  http.get('/api/sports/profiles/region-count', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const params = new URL(request.url).searchParams;
    const sportId = Number(params.get('sportId'));
    const regionId = Number(params.get('regionId'));
    if (!Number.isInteger(sportId) || !Number.isInteger(regionId)) {
      return HttpResponse.json(apiError('Bad request'), { status: 400 });
    }
    const counts: Record<number, number> = { 1: 128, 2: 57, 3: 9 };
    return HttpResponse.json(
      apiResponse({ sportId, regionId, count: regionId === 102 ? (counts[sportId] ?? 0) : 0 }),
    );
  }),

  // A22: caller-scoped — the owner comes from the JWT, not the path, and the
  // endpoint requires `hasRole('USER')` (anonymous → 401). SPORT-11 repointed
  // the client here from the removed `GET /sports/profiles/user/:userId`.
  // SPORT-10 (A20): `?includeInactive=true` also returns soft-deleted rows;
  // without it the list is active-only.
  http.get('/api/sports/profiles', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    const includeInactive =
      new URL(request.url).searchParams.get('includeInactive') === 'true';
    // MSW-1: replaces emptySportProfiles.ts's overrideSportProfilesToEmpty.
    if (getOverrides(sessionId).sportProfilesEmpty) {
      return HttpResponse.json(apiResponse([], 'User profiles retrieved successfully'));
    }
    const all = sportSessions.get(sessionId).userSportProfilesState;
    return HttpResponse.json(
      apiResponse<UserSportProfileResponse[]>(
        includeInactive ? all : all.filter((profile) => profile.isActive),
        'User profiles retrieved successfully',
      ),
    );
  }),

  http.get('/api/sports', ({ request }) => {
    // CLIENT-SESSION-54: with `resultsRanked` the sports have statistics on, so a game can be ranked.
    const catalog = getOverrides(sessionIdFromRequest(request)).resultsRanked
      ? mockSportCatalog.map((sport) => ({ ...sport, statisticsEnabled: true }))
      : mockSportCatalog;
    return HttpResponse.json(apiResponse(catalog, 'Sports retrieved successfully'));
  }),

  // ─── ADMIN-2 ───────────────────────────────────────────────────────────────
  // Admin-only in the real backend (@PreAuthorize hasRole('ADMIN')); these mirror
  // the auth requirement only as far as "must be authenticated" — role enforcement
  // is the server's job and the client never branches on it.
  http.get('/api/sports/all', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    return HttpResponse.json(
      apiResponse(session.adminSportCatalogState, 'All sports retrieved successfully'),
    );
  }),

  // A11's admin twin: resolves regardless of active state, matching what the PUT accepts.
  // This is what the admin editor reads.
  http.get('/api/sports/all/:sportId/attribute-schema', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    if (!session.adminSportCatalogState.some((entry) => entry.id === sportId)) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    return HttpResponse.json(
      apiResponse(
        session.attributeSchemaState[sportId] ?? null,
        'Attribute schema retrieved successfully',
      ),
    );
  }),

  // The member-facing read, still active-only (A6/A7 invisibility). Kept here — and kept
  // 404-ing for an inactive sport — so that a regression pointing the admin editor back at
  // this path fails a test instead of passing silently. SPORT-2 consumes this one — resolved
  // (A13), not the raw locale-map document the admin GET returns.
  http.get('/api/sports/:sportId/attribute-schema', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    const sport = session.adminSportCatalogState.find((entry) => entry.id === sportId);
    if (!sport || !sport.isActive) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    const rawSchema = session.attributeSchemaState[sportId] ?? null;
    return HttpResponse.json(
      apiResponse(
        rawSchema === null ? null : resolveAttributeSchema(rawSchema),
        'Attribute schema retrieved successfully',
      ),
    );
  }),

  // CLIENT-SESSION-15 / A17: the member-facing *session* attribute schema — already resolved
  // (one string per label) and carrying the `prefillable` / `prefillKey` markers on `#ref`
  // nodes. Active-only + 404 for an unknown/inactive sport, same as its profile-schema sibling
  // above. Served pre-resolved from the fixture (the raw `#ref` -> resolved translation is the
  // real backend's job, not modelled here).
  // CLIENT-GL-38 (SESSION-50): the member-facing result schema, raw as stored; null = no result logging.
  http.get('/api/sports/:sportId/result-schema', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    const sport = session.adminSportCatalogState.find((entry) => entry.id === sportId);
    if (!sport || !sport.isActive) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    return HttpResponse.json(
      apiResponse(session.resultSchemaState[sportId] ?? null, 'Result schema retrieved successfully'),
    );
  }),

  // SPORT-18: the admin read (inactive sports too) and the admin replace of the result schema. The real
  // server validates only maxRecords (an integer 1 to 500) and the 16 KB cap, then stores the rest as sent.
  http.get('/api/sports/all/:sportId/result-schema', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    if (!session.adminSportCatalogState.some((entry) => entry.id === sportId)) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    return HttpResponse.json(
      apiResponse(session.resultSchemaState[sportId] ?? null, 'Result schema retrieved successfully'),
    );
  }),

  http.put('/api/sports/:sportId/result-schema', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    if (!session.adminSportCatalogState.some((entry) => entry.id === sportId)) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    const body = (await request.json()) as Record<string, unknown> | null;
    const maxRecords = body?.maxRecords;
    if (body && (!Number.isInteger(maxRecords) || (maxRecords as number) < 1 || (maxRecords as number) > 500)) {
      return HttpResponse.json(
        apiError('maxRecords must be an integer from 1 to 500', 'SPORT_RESULT_SCHEMA_INVALID'),
        { status: 400 },
      );
    }
    session.resultSchemaState[sportId] = body && Object.keys(body).length > 0 ? body : null;
    return HttpResponse.json(apiResponse(session.resultSchemaState[sportId], 'Result schema updated successfully'));
  }),

  http.get('/api/sports/:sportId/session-attribute-schema', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    const sport = session.adminSportCatalogState.find((entry) => entry.id === sportId);
    if (!sport || !sport.isActive) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    return HttpResponse.json(
      apiResponse(
        defaultSessionAttributeSchemas()[sportId] ?? null,
        'Session attribute schema retrieved successfully',
      ),
    );
  }),

  http.put('/api/sports/:sportId/attribute-schema', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    // findById server-side, not the active-only cache — an inactive sport IS writable.
    if (!session.adminSportCatalogState.some((entry) => entry.id === sportId)) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    const body = (await request.json()) as SportAttributeSchema | null;
    // One stand-in for the real validator, enough to exercise the "server rejected it,
    // render the message verbatim" path without reimplementing the rest of its rules.
    if (body && body.defaultLocale === undefined) {
      return HttpResponse.json(apiError('Attribute schema must declare a defaultLocale'), {
        status: 400,
      });
    }
    const groupKeys = (body?.groups ?? []).map((group) => group.key);
    const duplicate = groupKeys.find((key, index) => groupKeys.indexOf(key) !== index);
    if (duplicate !== undefined) {
      return HttpResponse.json(apiError('Duplicate group key: ' + duplicate), { status: 400 });
    }
    session.attributeSchemaState[sportId] = body;
    return HttpResponse.json(apiResponse(body, 'Attribute schema updated successfully'));
  }),

  // ─── ADMIN-5 / A17 ─────────────────────────────────────────────────────────
  // Admin-only raw session schema read — resolves regardless of active state (the admin twin of
  // the active-only member `GET /api/sports/:sportId/session-attribute-schema` above). This is
  // what the admin session-schema editor reads.
  http.get('/api/sports/all/:sportId/session-attribute-schema', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    if (!session.adminSportCatalogState.some((entry) => entry.id === sportId)) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    return HttpResponse.json(
      apiResponse(
        session.sessionAttributeSchemaState[sportId] ?? null,
        'Session attribute schema retrieved successfully',
      ),
    );
  }),

  http.put('/api/sports/:sportId/session-attribute-schema', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    // findById server-side, not the active-only cache — an inactive sport IS writable.
    if (!session.adminSportCatalogState.some((entry) => entry.id === sportId)) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    const body = (await request.json()) as SessionAttributeSchema | null;
    // Stand-ins for two of A17's validator rules — enough to exercise the "server rejected it,
    // render the message verbatim" path without reimplementing the #ref resolver etc.
    if (body && body.defaultLocale === undefined) {
      return HttpResponse.json(
        apiError('Session attribute schema must declare a defaultLocale'),
        { status: 400 },
      );
    }
    const groupKeys = (body?.groups ?? []).map((group) => group.key);
    const duplicate = groupKeys.find((key, index) => groupKeys.indexOf(key) !== index);
    if (duplicate !== undefined) {
      return HttpResponse.json(apiError('Duplicate group key: ' + duplicate), { status: 400 });
    }
    session.sessionAttributeSchemaState[sportId] = body;
    return HttpResponse.json(apiResponse(body, 'Session attribute schema updated successfully'));
  }),

  http.put('/api/sports/:sportId', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const sportId = Number(params.sportId);
    const existing = session.adminSportCatalogState.find((entry) => entry.id === sportId);
    if (!existing) {
      return HttpResponse.json(apiError('Sport not found'), { status: 404 });
    }
    const body = (await request.json()) as Partial<SportResponse>;
    // sports.name is UNIQUE at the DB level. This used to arrive as an opaque 500 — no
    // existsByName guard in updateSport, and no DataIntegrityViolationException case in
    // GlobalExceptionHandler — which this handler mirrored deliberately. A11 (shipped with
    // ADMIN-2) added the guard, so the real response is now this readable 400, verified live.
    if (
      body.name !== undefined &&
      session.adminSportCatalogState.some(
        (entry) => entry.id !== sportId && entry.name === body.name,
      )
    ) {
      return HttpResponse.json(
        apiError("Sport with name '" + body.name + "' already exists"),
        { status: 400 },
      );
    }
    // null-means-skip, exactly like SportServiceImpl.updateSport.
    const updated: SportResponse = {
      ...existing,
      ...Object.fromEntries(
        Object.entries(body).filter(([, value]) => value !== null && value !== undefined),
      ),
      updatedAt: new Date().toISOString(),
    };
    session.adminSportCatalogState = session.adminSportCatalogState.map((entry) =>
      entry.id === sportId ? updated : entry,
    );
    return HttpResponse.json(apiResponse(updated, 'Sport updated successfully'));
  }),

  http.post('/api/sports/profiles', async ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const body = (await request.json()) as {
      sportId: number;
      skillLevel?: string;
      yearsOfExperience?: number;
      isResume?: boolean;
    };
    const session = sportSessions.get(sessionIdFromRequest(request));
    const existing = session.userSportProfilesState.find(
      (profile) => profile.sportId === body.sportId,
    );

    // SPORT-10 (A20): pure reactivation of a soft-deleted row — the request body is otherwise
    // ignored, the stored scalars/attributes are kept verbatim.
    if (body.isResume === true) {
      if (existing === undefined) {
        return HttpResponse.json(
          apiError('No deactivated profile to resume for this sport', 'PROFILE_NOT_RESUMABLE'),
          { status: 400 },
        );
      }
      if (existing.isActive) {
        return HttpResponse.json(
          apiError('Already has a profile for this sport', 'SPORT_PROFILE_ALREADY_EXISTS'),
          { status: 409 },
        );
      }
      const reactivated: UserSportProfileResponse = {
        ...existing,
        isActive: true,
        updatedAt: new Date().toISOString(),
      };
      session.userSportProfilesState = session.userSportProfilesState.map((profile) =>
        profile.id === existing.id ? reactivated : profile,
      );
      return HttpResponse.json(
        apiResponse(reactivated, 'Sport profile reactivated successfully'),
        { status: 201 },
      );
    }

    // Fresh create — only an *active* row blocks it (A7 reactivates a soft-deleted one).
    if (existing?.isActive) {
      return HttpResponse.json(
          apiError('Already has a profile for this sport', 'SPORT_PROFILE_ALREADY_EXISTS'),
          { status: 409 },
        );
    }
    if (session.userSportProfilesState.filter((profile) => profile.isActive).length >= 3) {
      return HttpResponse.json(apiError('Maximum number of sport profiles reached'), {
        status: 400,
      });
    }
    const created: UserSportProfileResponse = {
      id: existing?.id ?? session.nextProfileId++,
      userId: mockUser.id,
      sportId: body.sportId,
      sportName: mockSportCatalog.find((sport) => sport.id === body.sportId)?.name ?? 'Unknown',
      skillLevel: body.skillLevel ?? null,
      yearsOfExperience: body.yearsOfExperience ?? null,
      bio: null,
      attributes: null,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    session.userSportProfilesState = existing
      ? session.userSportProfilesState.map((profile) =>
          profile.id === existing.id ? created : profile,
        )
      : [...session.userSportProfilesState, created];
    return HttpResponse.json(apiResponse(created, 'Sport profile created successfully'), {
      status: 201,
    });
  }),

  // PROFILE-8: `/profile`'s Settings tab (PROFILE-4/useUpdateSportProfile) — didn't exist before
  // this ticket (PROFILE-7's visual-regression baselines never exercised a save, only a clean
  // load). `attributes` merges with the existing map rather than replacing it wholesale — mirrors
  // `UserSportProfileServiceImpl.updateProfile`'s real "an omitted key keeps its stored value"
  // behavior, which `buildSportProfileUpdatePayload`'s own doc comment documents as load-bearing.
  http.put('/api/sports/profiles/:profileId', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const profileId = Number(params.profileId);
    const existing = session.userSportProfilesState.find((profile) => profile.id === profileId);
    if (!existing) {
      return HttpResponse.json(apiError('Sport profile not found with id: ' + profileId), {
        status: 404,
      });
    }
    const body = (await request.json()) as {
      skillLevel: string;
      yearsOfExperience?: number;
      attributes?: Record<string, unknown>;
    };
    const updated: UserSportProfileResponse = {
      ...existing,
      skillLevel: body.skillLevel,
      ...(body.yearsOfExperience !== undefined && { yearsOfExperience: body.yearsOfExperience }),
      ...(body.attributes !== undefined && {
        attributes: { ...(existing.attributes ?? {}), ...body.attributes },
      }),
      updatedAt: new Date().toISOString(),
    };
    session.userSportProfilesState = session.userSportProfilesState.map((profile) =>
      profile.id === profileId ? updated : profile,
    );
    return HttpResponse.json(apiResponse(updated, 'Sport profile updated successfully'));
  }),

  // SPORT-10: soft delete — flips `isActive` to false, keeps the row (skill/YoE/attributes
  // intact) so `GET /sports/profiles?includeInactive=true` still returns it and it can be
  // reactivated via `POST { sportId, isResume: true }`. Mirrors `deleteProfile`'s A7 behaviour.
  http.delete('/api/sports/profiles/:profileId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sportSessions.get(sessionIdFromRequest(request));
    const profileId = Number(params.profileId);
    const existing = session.userSportProfilesState.find((profile) => profile.id === profileId);
    if (!existing) {
      return HttpResponse.json(apiError('Sport profile not found with id: ' + profileId), {
        status: 404,
      });
    }
    session.userSportProfilesState = session.userSportProfilesState.map((profile) =>
      profile.id === profileId
        ? { ...profile, isActive: false, updatedAt: new Date().toISOString() }
        : profile,
    );
    return HttpResponse.json(apiResponse(null, 'Sport profile deleted successfully'));
  }),
];

/** Test-only reset — used by the mock server's `/__mock/sessions/:id/reset`. */
export function resetSportHandlersState(sessionId: string): void {
  sportSessions.reset(sessionId);
}

/**
 * GRP-8 bug fix — the `sportProfilesEmpty` override used to only fake the
 * GET response, leaving the real `userSportProfilesState` at its default
 * (every sport the mock catalog serves — 2, post-SPORT-3) underneath. That
 * was fine for tests that only ever read the list (e.g. "zero sport profiles
 * renders without error"), but broke the first test to also POST a new
 * profile afterward: the create handler checked the real (still full) state
 * and 400'd with "Already has a profile for this sport" for Pickleball,
 * since the default fixture already includes it. Called alongside
 * `setOverride(sessionId, 'sportProfilesEmpty')` so the real state actually
 * is empty, not just the faked response.
 */
export function seedZeroSportProfilesState(sessionId: string): void {
  sportSessions.get(sessionId).userSportProfilesState = [];
}

/**
 * SPORT-10: give the caller a soft-deleted profile for `sportId` (default: Pickleball, id 3 —
 * which the default fixture holds as active) so the add-sport picker offers the reactivate
 * flow. Replaces any existing row for that sport with an inactive one carrying the given
 * skill/YoE, so `GET /sports/profiles?includeInactive=true` returns it and a plain
 * `GET /sports/profiles` does not.
 */
export function seedSoftDeletedSportProfile(
  sessionId: string,
  sportId = 3,
  previous: { skillLevel: string | null; yearsOfExperience: number | null } = {
    skillLevel: 'advanced',
    yearsOfExperience: 6,
  },
): void {
  const session = sportSessions.get(sessionId);
  const softDeleted: UserSportProfileResponse = {
    id: session.nextProfileId++,
    userId: mockUser.id,
    sportId,
    sportName: mockSportCatalog.find((sport) => sport.id === sportId)?.name ?? 'Unknown',
    skillLevel: previous.skillLevel,
    yearsOfExperience: previous.yearsOfExperience,
    bio: null,
    attributes: null,
    isActive: false,
    createdAt: '2026-05-01T10:00:00Z',
    updatedAt: '2026-06-01T10:00:00Z',
  };
  session.userSportProfilesState = [
    ...session.userSportProfilesState.filter((profile) => profile.sportId !== sportId),
    softDeleted,
  ];
}
