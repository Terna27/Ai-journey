// SALEMX_REPLY_NO_DIVIDER_LAVENDER_AUTHORS_V1
// SALEMX_REEL_COMMENT_LAVENDER_DIVIDERS_V1
// SALEMX_COMMENTS_POPUP_COMPOSER_FIXED_V2
// SALEMx_COMMENTS_KEYBOARD_FIX_V1
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import {
  createReelComment,
  deleteReelComment,
  getReelCommentReactors,
  getReelComments,
  removeReelCommentReaction,
  setReelCommentReaction,
  updateReelComment,
} from "../../api/reels";
import type {
  ReelComment,
  ReelCommentReactor,
  ReelCommentReactionState,
  ReelCommentReactionType,
} from "../../types/reel";
import type { RootStackParamList } from "../../navigation/types";

type Props = {
  visible: boolean;
  reelID: number | null;
  currentUserID?: number | null;
  onClose: () => void;
  onCommentCountChange: (reelID: number, delta: number) => void;
};

const SCREEN_HEIGHT = Dimensions.get("window").height;

const COMMENT_SHEET_HEIGHT = SCREEN_HEIGHT * 0.78;

const COMMENT_SHEET_EXPANDED = 0;
const COMMENT_SHEET_NORMAL = SCREEN_HEIGHT * 0.2;
const COMMENT_SHEET_COLLAPSED = SCREEN_HEIGHT * 0.43;
const COMMENT_SHEET_CLOSE_THRESHOLD = SCREEN_HEIGHT * 0.58;

const reactions: Array<{
  type: ReelCommentReactionType;
  emoji: string;
}> = [
  { type: "LOVE", emoji: "❤️" },
  { type: "LIKE", emoji: "👍" },
  { type: "LAUGH", emoji: "��" },
  { type: "FIRE", emoji: "🔥" },
  { type: "WOW", emoji: "😮" },
  { type: "SAD", emoji: "😢" },
];

function initials(name: string) {
  const trimmed = name.trim();

  if (!trimmed) {
    return "?";
  }

  return trimmed.slice(0, 1).toUpperCase();
}

function relativeTime(value: string) {
  const created = new Date(value).getTime();

  if (!Number.isFinite(created)) {
    return "";
  }

  const seconds = Math.max(0, Math.floor((Date.now() - created) / 1000));

  if (seconds < 60) {
    return "now";
  }

  const minutes = Math.floor(seconds / 60);

  if (minutes < 60) {
    return `${minutes}m`;
  }

  const hours = Math.floor(minutes / 60);

  if (hours < 24) {
    return `${hours}h`;
  }

  const days = Math.floor(hours / 24);

  if (days < 7) {
    return `${days}d`;
  }

  return new Date(value).toLocaleDateString();
}

function updateCommentTree(
  comments: ReelComment[],
  commentID: number,
  updater: (comment: ReelComment) => ReelComment,
): ReelComment[] {
  return comments.map((comment) => {
    if (comment.id === commentID) {
      return updater(comment);
    }

    if (!comment.replies?.length) {
      return comment;
    }

    return {
      ...comment,
      replies: updateCommentTree(comment.replies, commentID, updater),
    };
  });
}

type CommentReactionControlProps = {
  comment: ReelComment;
  expanded: boolean;
  busy: boolean;
  onOpen: () => void;
  onSelect: (reactionType: ReelCommentReactionType) => void;
};

function CommentReactionControl({
  comment,
  expanded,
  busy,
  onOpen,
  onSelect,
}: CommentReactionControlProps) {
  const progress = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: expanded ? 1 : 0,
      duration: expanded ? 220 : 180,
      useNativeDriver: false,
    }).start();
  }, [expanded, progress]);

  const selectedReaction = reactions.find(
    (reaction) => reaction.type === "LIKE",
  )!;

  const selected = comment.viewer_reaction === "LIKE";

  const animatedWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [34, 224],
  });

  const collapsedOpacity = progress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [1, 0, 0],
  });

  const expandedOpacity = progress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0, 1],
  });

  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1],
  });

  return (
    <Animated.View
      style={[
        styles.reactionPicker,
        {
          width: animatedWidth,
          transform: [{ scale }],
        },
      ]}
    >
      <Animated.View
        pointerEvents={expanded ? "none" : "auto"}
        style={[
          styles.reactionCollapsed,
          {
            opacity: collapsedOpacity,
          },
        ]}
      >
        <Pressable
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Open comment reactions"
          onPress={onOpen}
          style={({ pressed }) => [
            styles.reactionButton,
            selected && styles.reactionButtonSelected,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.reactionEmoji}>{selectedReaction.emoji}</Text>
        </Pressable>
      </Animated.View>

      <Animated.View
        pointerEvents={expanded ? "auto" : "none"}
        style={[
          styles.reactionExpanded,
          {
            opacity: expandedOpacity,
          },
        ]}
      >
        {reactions.map((reaction) => {
          const count = comment.reaction_counts?.[reaction.type] ?? 0;

          const reactionSelected = comment.viewer_reaction === reaction.type;

          return (
            <Pressable
              key={reaction.type}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`React ${reaction.type.toLowerCase()}`}
              onPress={() => onSelect(reaction.type)}
              style={({ pressed }) => [
                styles.reactionButton,
                reactionSelected && styles.reactionButtonSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.reactionEmoji}>{reaction.emoji}</Text>

              {count > 0 ? (
                <Text
                  style={[
                    styles.reactionCount,
                    reactionSelected && styles.reactionCountSelected,
                  ]}
                >
                  {count}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </Animated.View>
    </Animated.View>
  );
}

export function ReelCommentsSheet({
  visible,
  reelID,
  currentUserID,
  onClose,
  onCommentCountChange,
}: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const inputRef = useRef<TextInput>(null);

  const [comments, setComments] = useState<ReelComment[]>([]);
  const [body, setBody] = useState("");

  const [replyingTo, setReplyingTo] = useState<ReelComment | null>(null);
  const [editing, setEditing] = useState<ReelComment | null>(null);

  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");

  const [deletingIDs, setDeletingIDs] = useState<Set<number>>(() => new Set());

  const [reactionIDs, setReactionIDs] = useState<Set<number>>(() => new Set());

  const [expandedReactionCommentID, setExpandedReactionCommentID] = useState<
    number | null
  >(null);

  const [expandedReplyIDs, setExpandedReplyIDs] = useState<Set<number>>(
    () => new Set(),
  );

  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const sheetTranslateY = useRef(
    new Animated.Value(0),
  ).current;

  const sheetDragStartRef = useRef(COMMENT_SHEET_NORMAL);
  const commentListScrollYRef = useRef(0);

  const [reactorListVisible, setReactorListVisible] = useState(false);
  const [reactorListLoading, setReactorListLoading] = useState(false);
  const [reactorListError, setReactorListError] = useState("");
  const [reactorListEmoji, setReactorListEmoji] = useState("");
  const [reactorListCount, setReactorListCount] = useState(0);
  const [reactorListUsers, setReactorListUsers] = useState<
    ReelCommentReactor[]
  >([]);

  const animateCommentSheetTo = useCallback(
    (target: number) => {
      sheetDragStartRef.current = target;

      Animated.spring(sheetTranslateY, {
        toValue: target,
        damping: 24,
        stiffness: 230,
        mass: 0.8,
        useNativeDriver: true,
      }).start();
    },
    [sheetTranslateY],
  );

  const commentSheetPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,

      onMoveShouldSetPanResponder: (_, gesture) => {
        const vertical =
          Math.abs(gesture.dy) > 3 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx);

        if (!vertical) {
          return false;
        }

        const sheetIsExpanded =
          sheetDragStartRef.current <= COMMENT_SHEET_EXPANDED + 2;

        /*
         * While the sheet is not fully expanded, any vertical swipe
         * anywhere inside it should move the sheet.
         */
        if (!sheetIsExpanded) {
          return true;
        }

        /*
         * Once fully expanded:
         * - upward swipes belong to FlatList scrolling
         * - downward swipes move the sheet only when the list
         *   is already at its top.
         */
        if (gesture.dy < 0) {
          return false;
        }

        return commentListScrollYRef.current <= 1;
      },

      onMoveShouldSetPanResponderCapture: (_, gesture) => {
        const vertical =
          Math.abs(gesture.dy) > 3 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx);

        if (!vertical) {
          return false;
        }

        const sheetIsExpanded =
          sheetDragStartRef.current <= COMMENT_SHEET_EXPANDED + 2;

        if (!sheetIsExpanded) {
          return true;
        }

        if (gesture.dy < 0) {
          return false;
        }

        return commentListScrollYRef.current <= 1;
      },

      onPanResponderGrant: () => {
        sheetTranslateY.stopAnimation((value) => {
          sheetDragStartRef.current = value;
        });
      },

      onPanResponderMove: (_, gesture) => {
        /*
         * This directly follows the finger.
         * No spring animation is involved while dragging.
         */
        const nextPosition = sheetDragStartRef.current + gesture.dy;

        const clampedPosition = Math.max(
          COMMENT_SHEET_EXPANDED,
          Math.min(COMMENT_SHEET_HEIGHT, nextPosition),
        );

        sheetTranslateY.setValue(clampedPosition);
      },

      onPanResponderRelease: (_, gesture) => {
        const currentPosition = Math.max(
          COMMENT_SHEET_EXPANDED,
          Math.min(
            COMMENT_SHEET_HEIGHT,
            sheetDragStartRef.current + gesture.dy,
          ),
        );

        /*
         * Strong downward swipe or sufficiently low position:
         * close the sheet.
         */
        if (
          currentPosition >= COMMENT_SHEET_CLOSE_THRESHOLD ||
          gesture.vy > 1.35
        ) {
          Animated.timing(sheetTranslateY, {
            toValue: COMMENT_SHEET_HEIGHT,
            duration: 180,
            useNativeDriver: true,
          }).start(({ finished }) => {
            if (finished) {
              onClose();
            }
          });

          return;
        }

        /*
         * Fast upward swipe moves one level higher.
         */
        if (gesture.vy < -0.65) {
          if (currentPosition > COMMENT_SHEET_NORMAL + 20) {
            animateCommentSheetTo(COMMENT_SHEET_NORMAL);
          } else {
            animateCommentSheetTo(COMMENT_SHEET_EXPANDED);
          }

          return;
        }

        /*
         * Fast downward swipe moves one level lower.
         */
        if (gesture.vy > 0.65) {
          if (currentPosition < COMMENT_SHEET_NORMAL - 20) {
            animateCommentSheetTo(COMMENT_SHEET_NORMAL);
          } else {
            animateCommentSheetTo(COMMENT_SHEET_COLLAPSED);
          }

          return;
        }

        /*
         * Otherwise snap to whichever position is nearest.
         */
        const positions = [
          COMMENT_SHEET_EXPANDED,
          COMMENT_SHEET_NORMAL,
          COMMENT_SHEET_COLLAPSED,
        ];

        let nearest = positions[0];
        let nearestDistance = Math.abs(currentPosition - nearest);

        for (const position of positions.slice(1)) {
          const distance = Math.abs(currentPosition - position);

          if (distance < nearestDistance) {
            nearest = position;
            nearestDistance = distance;
          }
        }

        animateCommentSheetTo(nearest);
      },

      onPanResponderTerminate: (_, gesture) => {
        const currentPosition = Math.max(
          COMMENT_SHEET_EXPANDED,
          Math.min(
            COMMENT_SHEET_COLLAPSED,
            sheetDragStartRef.current + gesture.dy,
          ),
        );

        const positions = [
          COMMENT_SHEET_EXPANDED,
          COMMENT_SHEET_NORMAL,
          COMMENT_SHEET_COLLAPSED,
        ];

        let nearest = positions[0];

        for (const position of positions) {
          if (
            Math.abs(currentPosition - position) <
            Math.abs(currentPosition - nearest)
          ) {
            nearest = position;
          }
        }

        animateCommentSheetTo(nearest);
      },
    }),
  ).current;

  useEffect(() => {
    if (Platform.OS !== "android") {
      return;
    }

    const showSubscription = Keyboard.addListener(
      "keyboardDidShow",
      (event) => {
        setKeyboardHeight(Math.max(0, event.endCoordinates.height));
      },
    );

    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const loadComments = useCallback(async () => {
    if (!reelID) {
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await getReelComments(reelID, {
        limit: 30,
      });

      setComments(response.items);
    } catch {
      setError("Comments could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [reelID]);

  useEffect(() => {
    if (!visible || !reelID) {
      return;
    }

    sheetTranslateY.setValue(0);
    sheetDragStartRef.current = 0;
    commentListScrollYRef.current = 0;

    setComments([]);
    setBody("");
    setReplyingTo(null);
    setEditing(null);
    setExpandedReactionCommentID(null);
    setExpandedReplyIDs(new Set());
    setError("");

    setReactorListVisible(false);
    setReactorListLoading(false);
    setReactorListError("");
    setReactorListUsers([]);

    void loadComments();
  }, [loadComments, reelID, visible]);

  const focusComposer = () => {
    setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
  };

  const beginReply = (comment: ReelComment) => {
    if (comment.deleted) {
      return;
    }

    setEditing(null);
    setReplyingTo(comment);
    setBody("");
    focusComposer();
  };

  const beginEdit = (comment: ReelComment) => {
    if (comment.deleted || comment.user_id !== currentUserID) {
      return;
    }

    setReplyingTo(null);
    setEditing(comment);
    setBody(comment.body);
    focusComposer();
  };

  const cancelComposerMode = () => {
    setReplyingTo(null);
    setEditing(null);
    setBody("");
  };

  const toggleReplies = (commentID: number) => {
    setExpandedReplyIDs((current) => {
      const next = new Set(current);

      if (next.has(commentID)) {
        next.delete(commentID);
      } else {
        next.add(commentID);
      }

      return next;
    });
  };

  const submitComment = async () => {
    if (!reelID || posting) {
      return;
    }

    const trimmed = body.trim();

    if (!trimmed) {
      return;
    }

    setPosting(true);
    setError("");

    try {
      if (editing) {
        const updated = await updateReelComment(reelID, editing.id, trimmed);

        setComments((current) =>
          updateCommentTree(current, editing.id, (existing) => ({
            ...existing,
            ...updated,
            replies: existing.replies,
            reaction_counts: existing.reaction_counts,
            viewer_reaction: existing.viewer_reaction,
          })),
        );

        setEditing(null);
        setBody("");
        return;
      }

      await createReelComment(reelID, trimmed, replyingTo?.id ?? null);

      setReplyingTo(null);
      setBody("");

      onCommentCountChange(reelID, 1);

      await loadComments();
    } catch {
      setError(
        editing
          ? "The comment could not be updated."
          : replyingTo
            ? "Your reply could not be posted."
            : "Your comment could not be posted.",
      );
    } finally {
      setPosting(false);
    }
  };

  const removeComment = async (comment: ReelComment) => {
    if (
      !reelID ||
      comment.user_id !== currentUserID ||
      deletingIDs.has(comment.id)
    ) {
      return;
    }

    setDeletingIDs((current) => {
      const next = new Set(current);
      next.add(comment.id);
      return next;
    });

    setError("");

    try {
      await deleteReelComment(reelID, comment.id);

      if (editing?.id === comment.id) {
        cancelComposerMode();
      }

      onCommentCountChange(reelID, -1);

      await loadComments();
    } catch {
      setError("The comment could not be deleted.");
    } finally {
      setDeletingIDs((current) => {
        const next = new Set(current);
        next.delete(comment.id);
        return next;
      });
    }
  };

  const applyReactionState = (
    commentID: number,
    state: ReelCommentReactionState,
  ) => {
    setComments((current) =>
      updateCommentTree(current, commentID, (comment) => ({
        ...comment,
        reaction_counts: state.counts,
        viewer_reaction: state.viewer_reaction ?? null,
      })),
    );
  };

  const toggleReaction = async (
    comment: ReelComment,
    reactionType: ReelCommentReactionType,
  ) => {
    if (!reelID || comment.deleted || reactionIDs.has(comment.id)) {
      return;
    }

    setReactionIDs((current) => {
      const next = new Set(current);
      next.add(comment.id);
      return next;
    });

    setError("");

    setExpandedReactionCommentID(null);

    try {
      const state =
        comment.viewer_reaction === reactionType
          ? await removeReelCommentReaction(reelID, comment.id)
          : await setReelCommentReaction(reelID, comment.id, reactionType);

      applyReactionState(comment.id, state);
    } catch {
      setError("The reaction could not be updated.");
    } finally {
      setReactionIDs((current) => {
        const next = new Set(current);
        next.delete(comment.id);
        return next;
      });
    }
  };

  const openReactorList = async (
    comment: ReelComment,
    reactionType: ReelCommentReactionType,
    emoji: string,
    count: number,
  ) => {
    if (!reelID || comment.user_id !== currentUserID || count <= 0) {
      return;
    }

    setReactorListEmoji(emoji);
    setReactorListCount(count);
    setReactorListUsers([]);
    setReactorListError("");
    setReactorListVisible(true);
    setReactorListLoading(true);

    try {
      const response = await getReelCommentReactors(
        reelID,
        comment.id,
        reactionType,
      );

      setReactorListCount(response.count);
      setReactorListUsers(response.users);
    } catch {
      setReactorListError("Could not load the people who reacted.");
    } finally {
      setReactorListLoading(false);
    }
  };

  const closeReactorList = () => {
    setReactorListVisible(false);
    setReactorListLoading(false);
    setReactorListError("");
    setReactorListUsers([]);
  };

  const openReplyTargetProfile = (comment: ReelComment) => {
    const artistID = comment.reply_to?.artist_id;

    if (!artistID) {
      return;
    }

    navigation.navigate("ArtistDetails", {
      artistID,
    });
  };

  const renderComment = (comment: ReelComment, isReply = false) => {
    const own = comment.user_id === currentUserID;
    const reacting = reactionIDs.has(comment.id);

    const activeReactions = reactions.filter(
      (reaction) => (comment.reaction_counts?.[reaction.type] ?? 0) > 0,
    );

    return (
      <View
        key={comment.id}
        style={[styles.commentRow, isReply && styles.replyRow]}
      >
        {comment.author.avatar ? (
          <Image
            source={{ uri: comment.author.avatar }}
            style={[styles.avatarImage, isReply && styles.replyAvatar]}
          />
        ) : (
          <View style={[styles.avatar, isReply && styles.replyAvatar]}>
            <Text style={styles.avatarText}>
              {initials(comment.author.name)}
            </Text>
          </View>
        )}

        <View style={styles.commentContent}>
          <View style={styles.commentHeader}>
            <Text numberOfLines={1} style={styles.author}>
              {comment.author.name}
            </Text>

            <Text style={styles.time}>{relativeTime(comment.created_at)}</Text>

            {comment.edited && !comment.deleted ? (
              <Text style={styles.edited}>Edited</Text>
            ) : null}
          </View>

          <Text style={[styles.body, comment.deleted && styles.deletedBody]}>
            {!comment.deleted && comment.reply_to ? (
              <>
                <Text
                  onPress={() => openReplyTargetProfile(comment)}
                  style={[
                    styles.replyMention,
                    !comment.reply_to.artist_id && styles.replyMentionDisabled,
                  ]}
                >
                  @{comment.reply_to.name}
                </Text>{" "}
              </>
            ) : null}

            {comment.body}
          </Text>

          {!comment.deleted ? (
            <>
              <View style={styles.actions}>
                <Pressable hitSlop={6} onPress={() => beginReply(comment)}>
                  <Text style={styles.actionText}>Reply</Text>
                </Pressable>

                {!isReply && comment.replies?.length ? (
                  <Pressable
                    hitSlop={6}
                    onPress={() => toggleReplies(comment.id)}
                  >
                    <Text style={styles.viewRepliesText}>
                      {expandedReplyIDs.has(comment.id)
                        ? "Hide replies"
                        : `View replies (${comment.replies.length})`}
                    </Text>
                  </Pressable>
                ) : null}

                {own ? (
                  <Pressable hitSlop={6} onPress={() => beginEdit(comment)}>
                    <Text style={styles.actionText}>Edit</Text>
                  </Pressable>
                ) : null}

                {own ? (
                  <Pressable
                    disabled={deletingIDs.has(comment.id)}
                    hitSlop={6}
                    onPress={() => {
                      void removeComment(comment);
                    }}
                  >
                    <Text style={styles.deleteText}>
                      {deletingIDs.has(comment.id) ? "Deleting…" : "Delete"}
                    </Text>
                  </Pressable>
                ) : null}

                <CommentReactionControl
                  comment={comment}
                  expanded={expandedReactionCommentID === comment.id}
                  busy={reacting}
                  onOpen={() => {
                    setExpandedReactionCommentID(comment.id);
                  }}
                  onSelect={(reactionType) => {
                    void toggleReaction(comment, reactionType);
                  }}
                />
              </View>

              {activeReactions.length > 0 ? (
                <View style={styles.reactionSummary}>
                  {activeReactions.map((reaction) => {
                    const count = comment.reaction_counts?.[reaction.type] ?? 0;

                    const selected = comment.viewer_reaction === reaction.type;

                    return (
                      <Pressable
                        key={reaction.type}
                        disabled={reacting}
                        hitSlop={4}
                        accessibilityRole="button"
                        accessibilityLabel={`${reaction.type.toLowerCase()} reaction, ${count}`}
                        onPress={() => {
                          if (own) {
                            void openReactorList(
                              comment,
                              reaction.type,
                              reaction.emoji,
                              count,
                            );
                            return;
                          }

                          void toggleReaction(comment, reaction.type);
                        }}
                        style={({ pressed }) => [
                          styles.reactionSummaryItem,
                          selected && styles.reactionSummaryItemSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.reactionSummaryEmoji}>
                          {reaction.emoji}
                        </Text>

                        <Text
                          style={[
                            styles.reactionSummaryCount,
                            selected && styles.reactionSummaryCountSelected,
                          ]}
                        >
                          {count}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </>
          ) : null}

          {!isReply &&
          comment.replies?.length &&
          expandedReplyIDs.has(comment.id) ? (
            <View style={styles.replies}>
              {comment.replies.map((reply) => renderComment(reply, true))}
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const composerLabel = editing
    ? "Editing comment"
    : replyingTo
      ? "reply"
      : null;

  const placeholder = editing
    ? "Update your comment…"
    : replyingTo
      ? "Write a reply…"
      : "Add a comment…";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
        style={styles.overlay}
      >
        <Pressable
          accessibilityLabel="Close comments"
          style={styles.backdrop}
          onPress={onClose}
        />

        <Animated.View
          style={[
            styles.sheet,
            {
              transform: [{ translateY: sheetTranslateY }],
              maxHeight: "100%",
            },

          ]}
        >
          <View style={styles.dragHeader}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <Text style={styles.title}>Comments</Text>

              <Pressable
                accessibilityLabel="Close comments"
                accessibilityRole="button"
                hitSlop={10}
                onPress={onClose}
                style={({ pressed }) => [
                  styles.closeButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>
          </View>

          {loading ? (
            <View style={styles.state}>
              <ActivityIndicator size="small" color="#818CF8" />
            </View>
          ) : (
            <FlatList
              style={styles.commentsList}
              data={comments}
              keyExtractor={(item) => String(item.id)}
              scrollEventThrottle={16}
              onScroll={(event) => {
                commentListScrollYRef.current = Math.max(
                  0,
                  event.nativeEvent.contentOffset.y,
                );
              }}
              keyboardDismissMode={
                Platform.OS === "ios" ? "interactive" : "on-drag"
              }
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={
                comments.length === 0 ? styles.emptyList : styles.list
              }
              renderItem={({ item }) => renderComment(item)}
              ListEmptyComponent={
                <View style={styles.state}>
                  <Text style={styles.emptyTitle}>No comments yet</Text>

                  <Text style={styles.emptyText}>Start the conversation.</Text>
                </View>
              }
            />
          )}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {composerLabel ? (
            <View style={styles.composerMode}>
              <Text numberOfLines={1} style={styles.composerModeText}>
                {editing ? (
                  "Editing comment"
                ) : replyingTo ? (
                  <>
                    Replying to{" "}
                    <Text
                      onPress={() => {
                        if (replyingTo.author.user_id === currentUserID) {
                          return;
                        }

                        const artistID =
                          replyingTo.reply_to?.user_id ===
                          replyingTo.author.user_id
                            ? replyingTo.reply_to?.artist_id
                            : undefined;

                        if (artistID) {
                          navigation.navigate("ArtistDetails", {
                            artistID,
                          });
                        }
                      }}
                      style={styles.composerMention}
                    >
                      @{replyingTo.author.name}
                    </Text>
                  </>
                ) : null}
              </Text>

              <Pressable hitSlop={8} onPress={cancelComposerMode}>
                <Text style={styles.cancelMode}>Cancel</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.composer}>
            <TextInput
              ref={inputRef}
              value={body}
              onChangeText={setBody}
              placeholder={placeholder}
              placeholderTextColor="rgba(255,255,255,0.42)"
              maxLength={1000}
              multiline
              editable={!posting}
              style={styles.input}
              returnKeyType="send"
            />

            <Pressable
              accessibilityLabel={
                editing
                  ? "Update comment"
                  : replyingTo
                    ? "Post reply"
                    : "Post comment"
              }
              accessibilityRole="button"
              disabled={!body.trim() || posting}
              onPress={() => {
                void submitComment();
              }}
              style={({ pressed }) => [
                styles.postButton,
                (!body.trim() || posting) && styles.postButtonDisabled,
                pressed && styles.pressed,
              ]}
            >
              {posting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.postText}>{editing ? "Save" : "Post"}</Text>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>

      {reactorListVisible ? (
        <View style={styles.reactorOverlay}>
          <Pressable
            style={styles.reactorBackdrop}
            onPress={closeReactorList}
          />

          <View style={styles.reactorSheet}>
            <View style={styles.reactorHandle} />

            <View style={styles.reactorHeader}>
              <Text style={styles.reactorTitle}>
                {reactorListEmoji} {reactorListCount}
              </Text>

              <Pressable
                hitSlop={10}
                onPress={closeReactorList}
                accessibilityRole="button"
                accessibilityLabel="Close reaction list"
              >
                <Text style={styles.reactorClose}>×</Text>
              </Pressable>
            </View>

            <Text style={styles.reactorSubtitle}>People who reacted</Text>

            {reactorListLoading ? (
              <View style={styles.reactorState}>
                <ActivityIndicator size="small" color="#818CF8" />
              </View>
            ) : reactorListError ? (
              <View style={styles.reactorState}>
                <Text style={styles.reactorError}>{reactorListError}</Text>
              </View>
            ) : reactorListUsers.length === 0 ? (
              <View style={styles.reactorState}>
                <Text style={styles.reactorEmpty}>No reactions yet.</Text>
              </View>
            ) : (
              <FlatList
                data={reactorListUsers}
                keyExtractor={(item) => String(item.user_id)}
                style={styles.reactorList}
                contentContainerStyle={styles.reactorListContent}
                renderItem={({ item }) => (
                  <Pressable
                    disabled={!item.artist_id}
                    onPress={() => {
                      if (!item.artist_id) {
                        return;
                      }

                      closeReactorList();

                      navigation.navigate("ArtistDetails", {
                        artistID: item.artist_id,
                      });
                    }}
                    style={({ pressed }) => [
                      styles.reactorUser,
                      pressed && item.artist_id ? styles.pressed : null,
                    ]}
                  >
                    {item.avatar ? (
                      <Image
                        source={{ uri: item.avatar }}
                        style={styles.reactorAvatarImage}
                      />
                    ) : (
                      <View style={styles.reactorAvatar}>
                        <Text style={styles.reactorAvatarText}>
                          {initials(item.name)}
                        </Text>
                      </View>
                    )}

                    <View style={styles.reactorUserText}>
                      <Text numberOfLines={1} style={styles.reactorName}>
                        {item.name}
                      </Text>

                      {item.artist_id ? (
                        <Text style={styles.reactorArtistLabel}>
                          View artist
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                )}
              />
            )}
          </View>
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },

  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.50)",
  },

  commentsList: { flex: 1, minHeight: 0 },

  sheet: {
    height: COMMENT_SHEET_HEIGHT,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    backgroundColor: "#000000",
    overflow: "hidden",
    flexShrink: 1,
  },

  dragHeader: {
    flexShrink: 0,
    backgroundColor: "#000000",
  },

  handle: {
    alignSelf: "center",
    width: 38,
    height: 4,
    marginTop: 8,
    marginBottom: 3,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.25)",
  },

  header: {
    minHeight: 48,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 0,
    borderBottomColor: "#E6BE55",
  },

  title: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },

  closeButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },

  closeText: {
    color: "#FFFFFF",
    fontSize: 25,
    lineHeight: 27,
    fontWeight: "400",
  },

  list: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    paddingBottom: 22,
  },

  emptyList: {
    flexGrow: 1,
  },

  commentRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 10,
    marginHorizontal: 2,
    paddingHorizontal: 10,
    paddingTop: 12,
    paddingBottom: 13,
    borderRadius: 5,
    borderBottomWidth: 1,
    borderBottomColor: "#B9A6F5",
    backgroundColor: "#17171B",
    shadowColor: "#888888",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
    elevation: 3,
  },

  replyRow: {
    marginHorizontal: 0,
    marginBottom: 5,
    paddingTop: 9,
    paddingBottom: 9,

    backgroundColor: "transparent",

    borderBottomColor: "transparent",

    shadowOpacity: 0,

    elevation: 0,
    borderBottomWidth: 0,
    borderWidth: 0,
    shadowRadius: 0,
  },

  avatar: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#29292E",
  },

  avatarImage: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#29292E",
  },

  replyAvatar: {
    width: 26,
    height: 26,
    borderRadius: 10,
  },

  avatarText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
  },

  commentContent: {
    flex: 1,
    minWidth: 0,
    marginLeft: 10,
  },

  commentHeader: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 7,
  },

  author: {
    maxWidth: "62%",
    color: "#B9A6F5",
    fontSize: 12,
    fontWeight: "800",
  },

  time: {
    color: "rgba(255,255,255,0.42)",
    fontSize: 10,
  },

  edited: {
    color: "rgba(255,255,255,0.36)",
    fontSize: 9,
    fontWeight: "600",
  },

  body: {
    marginTop: 3,
    color: "rgba(255,255,255,0.92)",
    fontSize: 14,
    lineHeight: 17,
    fontWeight: "600",
  },

  deletedBody: {
    color: "rgba(255,255,255,0.40)",
    fontStyle: "italic",
  },

  replyMention: {
    color: "#4DA3FF",
    fontWeight: "800",
  },

  replyMentionDisabled: {
    color: "#4DA3FF",
  },

  actions: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  actionText: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 10,
    fontWeight: "700",
  },

  viewRepliesText: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 10,
    fontWeight: "800",
  },

  deleteText: {
    color: "rgba(255,142,120,0.82)",
    fontSize: 10,
    fontWeight: "700",
  },

  reactions: {
    marginTop: 7,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 5,
  },

  reactionPicker: {
    position: "relative",
    height: 33,
    overflow: "hidden",
    borderRadius: 10,
    backgroundColor: "rgba(28,28,32,0.96)",
  },

  reactionCollapsed: {
    ...StyleSheet.absoluteFill,
    alignItems: "flex-start",
    justifyContent: "center",
  },

  reactionExpanded: {
    position: "absolute",
    left: 3,
    top: 3,
    width: 218,
    height: 27,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },

  reactionButton: {
    minWidth: 31,
    height: 27,
    paddingHorizontal: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    borderRadius: 10,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "#000000",
  },

  reactionButtonSelected: {
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(129,140,248,0.14)",
  },

  reactionEmoji: {
    fontSize: 13,
  },

  reactionCount: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 9,
    fontWeight: "700",
  },

  reactionCountSelected: {
    color: "#FF8A70",
  },

  reactionSummary: {
    marginTop: 5,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "nowrap",
    gap: 6,
  },

  reactionSummaryItem: {
    height: 24,
    minWidth: 36,
    paddingHorizontal: 7,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.055)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  reactionSummaryItemSelected: {
    backgroundColor: "rgba(129,140,248,0.12)",
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  reactionSummaryEmoji: {
    fontSize: 13,
  },

  reactionSummaryCount: {
    color: "rgba(255,255,255,0.68)",
    fontSize: 10,
    fontWeight: "700",
  },

  reactionSummaryCountSelected: {
    color: "#FF9A82",
  },

  reactorOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 100,
    justifyContent: "flex-end",
  },

  reactorBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.55)",
  },

  reactorSheet: {
    maxHeight: "58%",
    minHeight: 220,
    paddingBottom: Platform.OS === "ios" ? 24 : 14,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    backgroundColor: "#000000",
  },

  reactorHandle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    marginTop: 8,
    marginBottom: 8,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.18)",
  },

  reactorHeader: {
    minHeight: 38,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  reactorTitle: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },

  reactorClose: {
    color: "rgba(255,255,255,0.70)",
    fontSize: 24,
    lineHeight: 26,
  },

  reactorSubtitle: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    color: "rgba(255,255,255,0.48)",
    fontSize: 10,
    fontWeight: "600",
  },

  reactorState: {
    minHeight: 130,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },

  reactorError: {
    color: "#FF8E78",
    fontSize: 11,
    textAlign: "center",
  },

  reactorEmpty: {
    color: "rgba(255,255,255,0.50)",
    fontSize: 11,
  },

  reactorList: {
    flexGrow: 0,
  },

  reactorListContent: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },

  reactorUser: {
    minHeight: 52,
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  reactorAvatarImage: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#000000",
  },

  reactorAvatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#000000",
  },

  reactorAvatarText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  reactorUserText: {
    flex: 1,
  },

  reactorName: {
    color: "#D98A3A",
    fontSize: 13,
    fontWeight: "800",
  },

  reactorArtistLabel: {
    marginTop: 2,
    color: "rgba(255,255,255,0.42)",
    fontSize: 9,
    fontWeight: "600",
  },

  replies: {
    marginTop: 5,
    marginLeft: 4,
    paddingLeft: 10,
    borderLeftWidth: 0,
    borderLeftColor: "#E6BE55",
  },

  state: {
    flex: 1,
    minHeight: 150,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },

  emptyText: {
    marginTop: 4,
    color: "rgba(255,255,255,0.50)",
    fontSize: 11,
  },

  errorText: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    color: "#FF8E78",
    fontSize: 10,
  },

  composerMode: {
    flexShrink: 0,
    minHeight: 34,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 0,
    borderTopColor: "#E6BE55",
    backgroundColor: "#000000",
  },

  composerModeText: {
    flex: 1,
    marginRight: 12,
    color: "rgba(255,255,255,0.62)",
    fontSize: 11,
    fontWeight: "700",
  },

  composerMention: {
    color: "#4DA3FF",
    fontWeight: "800",
  },

  cancelMode: {
    color: "#FF7A5C",
    fontSize: 10,
    fontWeight: "800",
  },

  composer: {
    flexShrink: 0,
    paddingHorizontal: 12,
    paddingTop: 9,
    paddingBottom: Platform.OS === "ios" ? 20 : 20,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    borderTopWidth: 0,
    borderTopColor: "#E6BE55",
    backgroundColor: "#000000",
  },

  input: {
    flex: 1,
    minHeight: 38,
    maxHeight: 88,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
    color: "#FFFFFF",
    fontSize: 12,
    backgroundColor: "#202024",
  },

  postButton: {
    minWidth: 58,
    height: 38,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#818CF8",
  },

  postButtonDisabled: {
    opacity: 0.4,
  },

  postText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900",
  },

  pressed: {
    opacity: 0.65,
  },
});
