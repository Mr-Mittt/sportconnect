import type { Meta, StoryObj } from '@storybook/react-vite';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { CreateGroupModal } from './CreateGroupModal';

const sportsByKey: Record<SportKey, SportProfile> = {
  football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  basketball: { key: 'basketball', label: 'Basketball', iconUrl: '/images/sports/basketball.png', colorRamp: 'coral' },
  tennis: { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
};

const meta = {
  title: 'Groups/CreateGroupModal',
  component: CreateGroupModal,
  args: {
    isOpen: true,
    onClose: () => {},
    sportsByKey,
    initialSport: 'football',
    initialGeo: { countryId: 1, regionId: 101 },
    onSubmit: () => {},
    isSubmitting: false,
    isError: false,
  },
} satisfies Meta<typeof CreateGroupModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The active sport (Football) and the owner's country and region are pre-filled; every one can be changed. */
export const PreFilled: Story = {};

/** No active sport yet and a profile with no country or region: the selects start empty and Create stays disabled until all are chosen. */
export const Empty: Story = {
  args: { initialSport: null, initialGeo: { countryId: null, regionId: null } },
};

export const Submitting: Story = {
  args: { isSubmitting: true },
};

/** CLIENT-ERR-5: a coded failure (409 `GROUP_NAME_TAKEN`) shows its specific line, not the static one. */
export const CodedErrorState: Story = {
  args: {
    isError: true,
    errorText: 'A group with this name already exists. Pick another name.',
  },
};

export const ErrorState: Story = {
  args: { isError: true },
};
