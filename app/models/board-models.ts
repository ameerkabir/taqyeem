import type { Board, BoardStatus, Category, Card, Member } from "../data/board.ts";
import type { GuidedStatus } from "./guided/session.ts";
import type { BoardPasscode } from "./passcodes/store.ts";

export type CreateCardResult =
  { ok: true; card: Card } | { ok: false; retryAfter: number };

/**
 * A joiner is refused when another member already has that name (compared after normalising
 * case, spacing and similar) or the board has MAX_BOARD_MEMBERS. A closed board does NOT refuse: closing blocks
 * contributions, not membership or reading. null from joinBoard means no such board.
 */
export type JoinBoardResult =
  | { ok: true; member: Member }
  | { ok: false; reason: "name_taken" | "board_full" };

export interface VoteResult {
  voted: boolean;
  count: number;
}

export interface CreateBoardInput {
  title: string;
  organiserDisplayName: string;
  /** A key from data/avatars.ts; anything else is stored as no avatar. */
  organiserAvatar?: string | null;
  /** Stored verbatim as category labels, in the creator's language. */
  categoryLabels: readonly string[];
}

export interface CreateBoardResult {
  board: Board;
  organiser: Member;
}

export interface BoardModels {
  createBoard(input: CreateBoardInput): Promise<CreateBoardResult>;
  getBoard(id: string): Promise<Board | null>;
  /** The guided session's stage and revision, or null for a legacy board. */
  getGuidedStatus(boardId: string): Promise<GuidedStatus | null>;
  setVotingOpen(boardId: string, votingOpen: boolean): Promise<Board | null>;
  setBoardStatus(boardId: string, status: BoardStatus): Promise<Board | null>;

  /** Removes the board and everything in it; false unless the member is its organiser. */
  deleteBoard(boardId: string, organiserId: string): Promise<boolean>;

  /** Kept out of `Board`, which is sent to browsers. */
  getPasscode(boardId: string): Promise<BoardPasscode | null>;
  /** Sets, replaces or (with null) removes the passcode hash; returns the new version. */
  setPasscode(boardId: string, hash: string | null): Promise<number>;

  listCategories(boardId: string): Promise<Category[]>;
  listCards(boardId: string): Promise<Card[]>;
  getCard(boardId: string, cardId: string): Promise<Card | null>;

  updateCard(
    boardId: string,
    cardId: string,
    changes: Pick<Card, "body" | "categoryId" | "isAnonymous">,
    preserveCategory?: boolean,
  ): Promise<Card | null>;

  deleteCard(boardId: string, cardId: string): Promise<boolean>;

  createCard(card: Card, submissionId: string): Promise<CreateCardResult>;
  listMembers(boardId: string): Promise<Member[]>;
  /** Adds a participant. The caller records the returned member in the viewer's session. */
  joinBoard(
    boardId: string,
    displayName: string,
    avatar?: string | null,
  ): Promise<JoinBoardResult | null>;
  listViewerVotes(boardId: string): Promise<string[]>;
  getViewerMemberId(boardId: string): Promise<string | null>;

  setCardVote(
    boardId: string,
    cardId: string,
    memberId: string,
    voted: boolean,
  ): Promise<VoteResult | null>;
}
