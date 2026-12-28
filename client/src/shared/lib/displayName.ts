/** The parts of a person that can make up the name shown for them (the signed-in user has all four). */
interface NamedPerson {
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  email?: string | null;
}

/**
 * The name shown for the signed-in user: the first and last name joined, whichever exists (an account with a first name only
 * shows that, never "Jane " or "Jane null"). Only when there is no name at all does it fall back to the username, then the email,
 * the same order as the server's `getFullName`.
 */
export function displayNameOf(person: NamedPerson): string {
  const name = [person.firstName, person.lastName]
    .map((part) => part?.trim() ?? '')
    .filter((part) => part !== '')
    .join(' ');
  return name || person.username?.trim() || person.email?.trim() || '';
}
