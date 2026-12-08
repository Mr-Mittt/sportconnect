package com.sportconnect.auth.config;

import com.sportconnect.auth.security.InternalServiceAuthFilter;
import com.sportconnect.auth.security.JwtAuthenticationEntryPoint;
import com.sportconnect.auth.security.JwtAuthenticationFilter;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.util.matcher.AntPathRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final JwtAuthenticationEntryPoint jwtAuthenticationEntryPoint;

    @Value("${app.internal-service-secret}")
    private String internalServiceSecret;

    /** INFRA-10: the deployed (prod) profile switches both springdoc features off; they stay on everywhere else. */
    @Value("${springdoc.swagger-ui.enabled:true}")
    private boolean swaggerUiEnabled;

    @Value("${springdoc.api-docs.enabled:true}")
    private boolean apiDocsEnabled;

    @Value("${app.cors.allowed-origins}")
    private String corsAllowedOrigins;

    @Value("${app.cors.allowed-methods}")
    private String corsAllowedMethods;

    @Value("${app.cors.allowed-headers}")
    private String corsAllowedHeaders;

    @Value("${app.cors.allow-credentials}")
    private boolean corsAllowCredentials;

    /**
     * Service-to-service traffic only ({@code /internal/**} — services/chat's cold-start
     * bootstrap pull, see services/chat/docs/SYNC_DESIGN.md). Deliberately a separate chain from
     * the JWT-authenticated one below, not an entry in its {@code permitAll} list — this is not
     * user authentication, and must never be reachable from outside the Docker network in prod
     * (an infra/reverse-proxy concern, not enforceable here). {@code @Order(1)} makes Spring
     * Security evaluate this chain's {@code securityMatcher} first.
     * <p>
     * {@link InternalServiceAuthFilter} is constructed directly here, never as a
     * {@code @Component} — see that class's Javadoc for why: a bean implementing {@code Filter}
     * gets auto-registered by Spring Boot as a global servlet filter regardless of which
     * {@code SecurityFilterChain} it's added to, which would apply this filter's rejection to
     * every request in the app, not just {@code /internal/**} ones.
     */
    @Bean
    @Order(1)
    public SecurityFilterChain internalSyncFilterChain(HttpSecurity http) throws Exception {
        http
                .securityMatcher("/internal/**")
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.anyRequest().permitAll())
                .addFilterBefore(new InternalServiceAuthFilter(internalServiceSecret), UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    @Order(2)
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(exception -> exception.authenticationEntryPoint(jwtAuthenticationEntryPoint))
                .authorizeHttpRequests(auth -> auth
                        // A7: the public auth surface is an explicit list, not "/api/auth/**" — a new
                        // endpoint added under /api/auth must be a conscious permitAll here, otherwise it
                        // defaults to authenticated. Everything below is reachable without a token because
                        // the caller has none yet. A28 removed register, login, the password-reset and
                        // verify-email endpoints and Swagger's oauth-token bridge: Keycloak owns them now.
                        .requestMatchers(HttpMethod.POST,
                                // A26: completes the Keycloak sign-in; the caller has no token yet, the code and PKCE
                                // verifier are the proof and Keycloak checks them.
                                "/api/auth/callback",
                                // A26: confirm or decline a re-activation after the sign-in answered ACCOUNT_DEACTIVATED;
                                // the caller has no token (it was withheld), the one-time ticket is the proof.
                                "/api/auth/reactivate",
                                "/api/auth/reactivate/cancel",
                                "/api/auth/refresh",
                                // A26: driven by the refresh-token cookie (SameSite=Strict, Path=/api/auth), not a Bearer
                                // token, which is often expired by the time someone logs out. No cookie is a no-op 200.
                                "/api/auth/logout").permitAll()
                        // A7: nothing under /api/sports is public any more (it was a blanket permitAll
                        // since the initial commit, with the real gating left to @PreAuthorize — which
                        // answered an anonymous caller 403 instead of 401). The catalogue reads
                        // (GET /api/sports, /{id}, /category/{c}) have no anonymous caller: the only
                        // anonymous client routes are /login and /register, and signup logs the user in
                        // before sport selection. The A21/A22 caller-scoped profile matchers that used to
                        // sit here are covered by anyRequest().authenticated() below.

                        // REF-1: languages / countries / regions are public, read-only reference data — the
                        // sign-up form needs its dropdowns before an account exists. GET only, plus the one
                        // exact POST below. Ordered before anyRequest (first-match-wins).
                        .requestMatchers(HttpMethod.GET, "/api/reference/**").permitAll()
                        // REF-2: the sign-up pre-fill sends browser signals (locales, timezone, optionally
                        // coordinates) and gets reference rows back. A POST only because it carries a body; it
                        // is read-only and identity-free. Deliberately the one exact path, not /api/reference/**
                        // for POST — any other POST under it must stay authenticated.
                        .requestMatchers(HttpMethod.POST, "/api/reference/resolve").permitAll()
                        // B11: a signed-out visitor can read ONE public post and its comments (the shared link,
                        // /posts/:id). Exactly these two GET paths, and the id is numeric on purpose: a bare
                        // {postId} would also match /api/posts/feed, /mine and /broadcast, which must stay
                        // authenticated. Who may see which post is PostGate's rule (a null viewer sees only a
                        // public USER_FEED post), not this list's; every write under /api/posts stays authenticated.
                        .requestMatchers(HttpMethod.GET,
                                "/api/posts/{postId:[0-9]+}",
                                "/api/posts/{postId:[0-9]+}/comments").permitAll()
                        // B12, SESSION-98: the link-preview cards of a shared post, session and region/country board (HTML for crawlers; the proxy routes only
                        // preview user agents here). One numeric path; the service answers the generic card for
                        // anything a stranger may not read, so nothing about a post leaks through it.
                        .requestMatchers(HttpMethod.GET,
                                "/api/share/posts/{postId:[0-9]+}",
                                "/api/share/sessions/{sessionId:[0-9]+}",
                                "/api/share/leaderboards/regions/{regionId:[0-9]+}",
                                "/api/share/leaderboards/countries/{countryId:[0-9]+}").permitAll()
                        // SESSION-97: a signed-out visitor reads ONE standalone public session, its player list, and the
                        // region and country boards (the shared links /sessions/:id and /leaderboards/...). Numeric ids on
                        // purpose: a bare {sessionId} would also match /upcoming, /requested, /history, /discover, /joined.
                        // SessionDetailGate decides who sees which session (a null viewer sees only a public session with no
                        // group); group and season boards, the discussion thread, the records and every write stay authenticated.
                        .requestMatchers(HttpMethod.GET,
                                "/api/sessions/{sessionId:[0-9]+}",
                                "/api/sessions/{sessionId:[0-9]+}/participants",
                                "/api/leaderboards/regions/{regionId:[0-9]+}",
                                "/api/leaderboards/countries/{countryId:[0-9]+}").permitAll()
                        // U11: no longer public — every GET under /api/users/** now either already
                        // had its own @PreAuthorize (search, friends/**, me/preferences) or gained
                        // one this ticket (the id/email/username lookups, the check/* endpoints,
                        // and the new /me). Nothing anonymous remains under this path.
                        // A7: hashtag reads (trending, suggest, posts-by-hashtag) are authenticated too —
                        // no anonymous client route calls them, and every other feed already requires a JWT.

                        // Static resources (images, etc.)
                        .requestMatchers("/images/**").permitAll()

                        // NTF-3: STOMP live-delivery WebSocket handshake. The HTTP upgrade request
                        // itself carries no auth (a browser's native WebSocket handshake can't set
                        // custom headers) — real auth happens at the STOMP CONNECT frame via
                        // StompAuthChannelInterceptor (notification-impl), which reads the JWT off
                        // the frame's own Authorization header instead.
                        .requestMatchers("/ws/**").permitAll()

                        // Swagger/OpenAPI — /api-docs is this app's customized springdoc path
                        // (see application.yml); /v3/api-docs is the springdoc default, kept
                        // permitted too in case the customization is ever reverted. INFRA-10: public only
                        // while springdoc serves them; with the feature off (prod) nothing is named here
                        // and an anonymous call gets the same filter-chain 401 as any unknown path.
                        .requestMatchers(swaggerPublicPaths()).permitAll()

                        // Health check
                        .requestMatchers("/actuator/health").permitAll()

                        // All other requests require authentication
                        .anyRequest().authenticated()
                )
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    /**
     * The Swagger UI and OpenAPI document paths that may be called without a token (INFRA-10): the UI paths only while
     * {@code springdoc.swagger-ui.enabled} is true and the document paths only while {@code springdoc.api-docs.enabled}
     * is true (both default to true; {@code application-prod.yml} sets both to false). Built as a matcher rather than a
     * string list so that "nothing is public" is an ordinary result, not an empty-argument case.
     */
    private RequestMatcher swaggerPublicPaths() {
        List<RequestMatcher> matchers = new ArrayList<>();
        if (swaggerUiEnabled) {
            matchers.add(new AntPathRequestMatcher("/swagger-ui/**"));
            matchers.add(new AntPathRequestMatcher("/swagger-ui.html"));
        }
        if (apiDocsEnabled) {
            matchers.add(new AntPathRequestMatcher("/api-docs/**"));
            matchers.add(new AntPathRequestMatcher("/v3/api-docs/**"));
        }
        return request -> matchers.stream().anyMatch(matcher -> matcher.matches(request));
    }

    /**
     * Reads every value from {@code app.cors.*} (application.yml, overridable per-profile or via
     * the {@code CORS_ORIGINS} env var) — previously this hardcoded its own origin/method/header
     * list in Java, silently ignoring those properties entirely (they were dead config: setting
     * {@code CORS_ORIGINS} never actually changed anything). {@code setAllowedOriginPatterns},
     * not {@code setAllowedOrigins}, so a dev-profile entry can use a {@code *} wildcard (e.g. for
     * a phone reaching the Vite dev server over LAN) — {@code setAllowedOrigins} requires an exact
     * string match and additionally forbids {@code *} outright once {@code allowCredentials} is
     * true, which this app always needs for the refresh-token cookie.
     */
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOriginPatterns(splitCsv(corsAllowedOrigins));
        configuration.setAllowedMethods(splitCsv(corsAllowedMethods));
        configuration.setAllowedHeaders(splitCsv(corsAllowedHeaders));
        configuration.setAllowCredentials(corsAllowCredentials);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    private static List<String> splitCsv(String csv) {
        return Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .toList();
    }
}
