import { MentionChip } from './MentionChip';
import { parseMarkup } from '@/shared/lib/mentionMarkup';
import { cn } from '@/shared/lib/utils';
import { HashtagText } from './HashtagText';

interface PostTextProps {
  /** The stored post or comment text: tags written as `@[Full Name](userId)`, hashtags as `#tag`. */
  text: string;
  onHashtagClick: (tag: string) => void;
  className?: string;
}

/**
 * CLIENT-GL-50 part 2: the body of a post or a comment with its tags drawn as chips and its `#hashtags` still clickable.
 * The name shown is the one stored in the text; the id is never shown. Line breaks of the text show (`pre-line`), and
 * text without any tag renders exactly as `HashtagText` did.
 */
export function PostText({ text, onHashtagClick, className }: PostTextProps) {
  return (
    <p className={cn('whitespace-pre-line', className)}>
      {parseMarkup(text).map((segment, index) =>
        segment.kind === 'text' ? (
          <HashtagText key={index} text={segment.text} onHashtagClick={onHashtagClick} as="span" />
        ) : (
          <MentionChip key={`${index}-${segment.userId}`} userId={segment.userId} name={segment.name} />
        ),
      )}
    </p>
  );
}
