import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeSeason, seasonDefaults } from '../seasonTestData';
import { SeasonForm } from './SeasonForm';

const meta = {
  title: 'Groups/Seasons/SeasonForm',
  component: SeasonForm,
  args: {
    season: null,
    defaults: seasonDefaults,
    onSubmit: () => {},
    onDiscard: () => {},
    isSaving: false,
  },
  decorators: [
    (Story) => (
      <div className="max-w-[48rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SeasonForm>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A new season: no name, no dates, Automatic; Create waits for a name and the dates. */
export const Create: Story = {};
/** The server refused the dates: its coded line sits above the fields. */
export const OverlapError: Story = {
  args: {
    errorText: 'These dates overlap Autumn ladder (Nov 1 – Nov 30, 2026). Pick dates that do not.',
  },
};
/** An edit of a scheduled season: Save needs a change, and Cancel season is offered. */
export const Edit: Story = {
  args: { season: makeSeason({ inheritRanks: true }), onCancelSeason: () => {} },
};
export const Saving: Story = { args: { season: makeSeason(), isSaving: true } };
