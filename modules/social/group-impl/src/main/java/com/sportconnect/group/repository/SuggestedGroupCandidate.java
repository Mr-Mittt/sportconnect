package com.sportconnect.group.repository;

import java.time.Instant;

/**
 * B26: one candidate of "Groups you may want to join": only the three values the ordering and the page need, selected by a
 * constructor expression ({@link GroupRepository#findSuggestedCandidates}). The group row itself is read afterwards, for the page's
 * ids only.
 */
public record SuggestedGroupCandidate(Long id, Instant createdAt, Long memberCount) {
}
