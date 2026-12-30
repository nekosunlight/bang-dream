// Team rules, checked before saving so the player gets every problem at once.
// The database enforces the same rules (see docs/ARCHITECTURE.md) except where noted.

export type Region = "GLOBAL" | "JP";

export const MAX_TEAM_SIZE = 5;
export const LEADER_POSITION = 3;

/** An owned card as loaded from the database, with the region and character of its base card. */
export interface OwnedCard {
  id: string;
  collectionId: string;
  region: Region;
  cardId: string;
}

export interface OwnedMember extends OwnedCard {
  characterId: number;
}

export interface TeamSlotInput {
  position: number;
  /** null = the id was looked up and not found. */
  member: OwnedMember | null;
  /** Left out = no Snapshot equipped, which is allowed. null = looked up and not found. */
  snapshot?: OwnedCard | null;
}

export interface TeamInput {
  collection: { id: string; region: Region };
  slots: readonly TeamSlotInput[];
}

export type TeamIssueCode =
  | "TOO_MANY_MEMBERS"
  | "INCOMPLETE_TEAM"
  | "INVALID_POSITION"
  | "DUPLICATE_POSITION"
  | "MEMBER_NOT_FOUND"
  | "SNAPSHOT_NOT_FOUND"
  | "DUPLICATE_MEMBER"
  | "DUPLICATE_CHARACTER"
  | "DUPLICATE_SNAPSHOT"
  | "WRONG_COLLECTION"
  | "WRONG_REGION";

export interface TeamIssue {
  code: TeamIssueCode;
  position?: number;
  message: string;
}

export interface TeamValidationOptions {
  /** Require all five positions. Leave off for drafts; turn on before calculating. */
  requireComplete?: boolean;
}

export function validateTeam(team: TeamInput, options: TeamValidationOptions = {}): TeamIssue[] {
  const issues: TeamIssue[] = [];
  const { collection, slots } = team;
  const positions = new Set<number>();
  const members = new Set<string>();
  const characters = new Set<number>();
  const snapshots = new Set<string>();

  if (slots.length > MAX_TEAM_SIZE) {
    issues.push({ code: "TOO_MANY_MEMBERS", message: `A team has at most ${MAX_TEAM_SIZE} members, got ${slots.length}` });
  }

  for (const { position, member, snapshot } of slots) {
    const report = (code: TeamIssueCode, message: string) => issues.push({ code, position, message });

    if (!Number.isInteger(position) || position < 1 || position > MAX_TEAM_SIZE) {
      report("INVALID_POSITION", `Position must be 1-${MAX_TEAM_SIZE}, got ${position}`);
    } else if (positions.has(position)) {
      report("DUPLICATE_POSITION", `Position ${position} is used twice`);
    }
    positions.add(position);

    const checkOwner = (label: string, card: OwnedCard) => {
      if (card.collectionId !== collection.id) report("WRONG_COLLECTION", `${label} ${card.id} belongs to another collection`);
      if (card.region !== collection.region) report("WRONG_REGION", `${label} ${card.id} is ${card.region}, the collection is ${collection.region}`);
    };

    if (member === null) {
      report("MEMBER_NOT_FOUND", "Member does not exist");
    } else {
      checkOwner("Member", member);
      if (members.has(member.cardId)) {
        report("DUPLICATE_MEMBER", `Member card ${member.cardId} is used twice`);
      } else if (characters.has(member.characterId)) {
        // Rule from Haneoka's team builder guide (SOURCED). Not enforced by the database.
        report("DUPLICATE_CHARACTER", `Character ${member.characterId} is used twice`);
      }
      members.add(member.cardId);
      characters.add(member.characterId);
    }

    if (snapshot === null) {
      report("SNAPSHOT_NOT_FOUND", "Snapshot does not exist");
    } else if (snapshot !== undefined) {
      checkOwner("Snapshot", snapshot);
      if (snapshots.has(snapshot.cardId)) report("DUPLICATE_SNAPSHOT", `Snapshot ${snapshot.cardId} is used twice`);
      snapshots.add(snapshot.cardId);
    }
  }

  if (options.requireComplete) {
    for (let position = 1; position <= MAX_TEAM_SIZE; position++) {
      if (positions.has(position)) continue;
      const role = position === LEADER_POSITION ? " (Leader)" : "";
      issues.push({ code: "INCOMPLETE_TEAM", position, message: `Position ${position}${role} is empty` });
    }
  }
  return issues;
}

export class TeamValidationError extends Error {
  readonly issues: readonly TeamIssue[];

  constructor(issues: readonly TeamIssue[]) {
    super(issues.map((issue) => issue.message).join("; "));
    this.name = "TeamValidationError";
    this.issues = issues;
  }
}

export function assertValidTeam(team: TeamInput, options?: TeamValidationOptions): void {
  const issues = validateTeam(team, options);
  if (issues.length > 0) throw new TeamValidationError(issues);
}
