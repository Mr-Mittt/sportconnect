import { MentionChip } from './MentionChip';
import { LinkifiedText } from './LinkifiedText';
import { parseMarkup } from '@/shared/lib/mentionMarkup';

interface MentionTextProps {
  /** The stored comment text, tags written as `@[Full Name](userId)`. */
  text: string;
  className?: string;
}

/**
 * CLIENT-GL-50: a session comment with its tags drawn as chips. The name shown is the one stored in the text (a person
 * who left or changed their name still reads as tagged); the id is never shown. Markup that cannot be read stays as
 * plain text.
 */
export function MentionText({ text, className }: MentionTextProps) {
  return (
    <p className={className}>
      {parseMarkup(text).map((segment, index) =>
        segment.kind === 'text' ? (
          <LinkifiedText key={index} text={segment.text} />
        ) : (
          <MentionChip key={`${index}-${segment.userId}`} userId={segment.userId} name={segment.name} />
        ),
      )}
    </p>
  );
}
