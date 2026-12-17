import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import axios from 'axios';
import { BookmarksForm } from '../BookmarksForm';

jest.mock('../../../../store/store', () => ({
  store: { dispatch: jest.fn(), getState: jest.fn() },
}));
jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const hash = 'c'.repeat(64);
const category = {
  id: 1,
  name: 'Test',
  isPinned: false,
  isPublic: true,
  orderId: 0,
  bookmarks: [],
};

function makeStore() {
  const initialState = {
    bookmarks: {
      loading: false,
      errors: undefined,
      categories: [category],
      categoryInEdit: null,
      bookmarkInEdit: null,
    },
    config: { loading: false, config: {}, customQueries: [] },
    auth: { isAuthenticated: true, token: 'test' },
  };
  const rootReducer = (state = initialState) => state;
  return createStore(rootReducer, applyMiddleware(thunk));
}

function renderForm(props = {}) {
  return render(
    <Provider store={makeStore()}>
      <BookmarksForm modalHandler={jest.fn()} {...props} />
    </Provider>
  );
}

describe('BookmarksForm favicon state machine', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockedAxios.get.mockResolvedValue({
      data: { success: true, data: { useOrdering: 'asc' } },
    } as any);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('auto-resolves an empty icon after URL input and fills the icon', async () => {
    mockedAxios.post.mockResolvedValue({
      data: {
        success: true,
        data: {
          icon: `favicons/${hash}.png`,
          format: 'png',
          bytes: 68,
          width: 1,
          height: 1,
          cached: false,
        },
      },
    });
    renderForm();
    fireEvent.change(screen.getByLabelText('Bookmark URL'), {
      target: { value: 'https://www.example.org/' },
    });
    await act(async () => {
      jest.advanceTimersByTime(700);
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Bookmark Icon (optional)') as HTMLInputElement).value
      ).toBe(`favicons/${hash}.png`)
    );
    expect(mockedAxios.post).toHaveBeenCalledWith(
      '/api/favicons/resolve',
      { url: 'https://www.example.org/' },
      expect.anything()
    );
  });

  it('never auto-overwrites a manual icon', async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText('Bookmark Icon (optional)'), {
      target: { value: 'book-open-outline' },
    });
    fireEvent.change(screen.getByLabelText('Bookmark URL'), {
      target: { value: 'https://www.example.org/' },
    });
    await act(async () => {
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(mockedAxios.post).not.toHaveBeenCalledWith(
      '/api/favicons/resolve',
      expect.anything(),
      expect.anything()
    );
    expect(
      (screen.getByLabelText('Bookmark Icon (optional)') as HTMLInputElement).value
    ).toBe('book-open-outline');
  });


  it('handles 409 manual protection by confirming, then sending force=true', async () => {
    const manualBookmark = {
      id: 9,
      name: 'Manual',
      url: 'https://www.example.org/',
      categoryId: 1,
      icon: 'book-open-outline',
      isPublic: 1,
      orderId: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    mockedAxios.post
      .mockRejectedValueOnce({
        response: { status: 409, data: { code: 'ICON_MANUAL_PROTECTED' } },
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: { ...manualBookmark, icon: `favicons/${hash}.png` },
          meta: { changed: true, format: 'png' },
        },
      });
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);

    renderForm({ bookmark: manualBookmark });
    fireEvent.click(screen.getByRole('button', { name: 'Fetch icon' }));
    await waitFor(() =>
      expect(mockedAxios.post).toHaveBeenCalledTimes(2)
    );
    expect(mockedAxios.post).toHaveBeenNthCalledWith(
      1,
      '/api/bookmarks/9/favicon/refresh',
      { force: false },
      expect.anything()
    );
    expect(mockedAxios.post).toHaveBeenNthCalledWith(
      2,
      '/api/bookmarks/9/favicon/refresh',
      { force: true },
      expect.anything()
    );
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Bookmark Icon (optional)') as HTMLInputElement)
          .value
      ).toBe(`favicons/${hash}.png`)
    );
    confirmSpy.mockRestore();
  });

  it('does not block save while a favicon request is pending', async () => {
    let resolveFavicon: (value: any) => void = () => {};
    mockedAxios.post.mockImplementation((url: string) => {
      if (url === '/api/favicons/resolve') {
        return new Promise((resolve) => { resolveFavicon = resolve; }) as any;
      }
      return Promise.resolve({ data: { success: true, data: {} } }) as any;
    });

    renderForm();
    fireEvent.change(screen.getByLabelText('Bookmark Name'), {
      target: { value: 'Example' },
    });
    fireEvent.change(screen.getByLabelText('Bookmark URL'), {
      target: { value: 'https://www.example.org/' },
    });
    fireEvent.change(screen.getByLabelText('Bookmark Category'), {
      target: { value: '1' },
    });
    await act(async () => {
      jest.advanceTimersByTime(700);
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Add new bookmark' }));
    await waitFor(() =>
      expect(mockedAxios.post).toHaveBeenCalledWith(
        '/api/bookmarks',
        expect.anything(),
        expect.anything()
      )
    );
    // The pending favicon resolve is intentionally not awaited by submit.
    expect(resolveFavicon).toBeDefined();
    await act(async () => {
      resolveFavicon({
        data: {
          success: true,
          data: {
            icon: `favicons/${hash}.png`,
            format: 'png',
            bytes: 68,
            width: 1,
            height: 1,
            cached: false,
          },
        },
      });
      await Promise.resolve();
    });
  });
});
