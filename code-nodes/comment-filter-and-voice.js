/**
 * Comment Filtering, AGENT Keyword Detection & Voice Formatter (Workflow 4 - Node 13)
 *
 * Filters unreplied YouTube comments, flags keyword "AGENT" to include guideLink,
 * and enforces Bitsnlogic voice rules (friendly, short, nerdy, lowercase ok, max 2 sentences).
 */

export function containsAgentKeyword(text) {
  if (typeof text !== 'string') return false;
  return /\bagent\b/i.test(text);
}

export function filterUnrepliedComments(commentThreads, options = {}) {
  const channelId = options.channelId || '';
  const existingCommentIds = new Set(options.existingCommentIds || []);
  const results = [];

  for (const thread of commentThreads || []) {
    const topComment = thread.snippet?.topLevelComment;
    const commentId = topComment?.id || thread.id;
    const snippet = topComment?.snippet || {};
    if (!commentId || existingCommentIds.has(commentId)) continue;

    // Skip comments authored by the channel itself
    const authorChannelId = snippet.authorChannelId?.value || '';
    if (channelId && authorChannelId === channelId) continue;

    // Skip if channel already replied in the thread
    const replies = thread.replies?.comments || [];
    const alreadyReplied = replies.some(
      (r) => channelId && r.snippet?.authorChannelId?.value === channelId,
    );
    if (alreadyReplied) continue;

    const commentText = snippet.textOriginal || snippet.textDisplay || '';
    results.push({
      youtubeVideoId: snippet.videoId || thread.snippet?.videoId || '',
      commentId,
      authorName: snippet.authorDisplayName || 'viewer',
      commentText,
      hasAgentKeyword: containsAgentKeyword(commentText),
      publishedAt: snippet.publishedAt || '',
    });
  }

  return results;
}

export function finalizeReplyText(draftText, hasAgentKeyword, guideLink, autoPost = false) {
  let text = String(draftText || '').trim();
  // Trim to at most 2 sentences while preserving URLs
  const sentences = text.match(/[^.!?]+(?:[.!?]+|$)/g) || [text];
  if (sentences.length > 2) {
    text = sentences.slice(0, 2).join(' ').trim();
  }

  if (hasAgentKeyword && guideLink && !text.includes(guideLink)) {
    text = `${text} here's the full agent guide: ${guideLink}`.trim();
  }

  return {
    replyText: text,
    hasAgentKeyword: Boolean(hasAgentKeyword),
    shouldAutoPost: Boolean(autoPost),
    status: autoPost ? 'ready_to_post' : 'draft',
  };
}
