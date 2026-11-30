"use client";

import { useTrackItemList } from "@/components/Analytics/useTrackItemList";
import { ITEM_LISTS, toAnalyticsItem } from "@/lib/analytics";
import type { Collection, ProductCard } from "@/lib/shopify/types";
import { classNames } from "@/lib/utils/classNames";

import { loadMoreDocuments } from "./actions";
import { FIRST_ROW_CARD_COUNT } from "./constants";
import { DocumentCard } from "./DocumentCard";
import { FeaturedCard } from "./FeaturedCard";
import { useDebouncedSearch } from "./hooks/useDebouncedSearch";
import { useLoadMore } from "./hooks/useLoadMore";
import { useTrackSearch } from "./hooks/useTrackSearch";
import { LoadMoreButton } from "./LoadMoreButton";
import { SearchInput } from "./SearchInput";

interface DocumentsCatalogProps {
  categories: Collection[];
  selectedCategory: string | null;
  query: string;
  initialProducts: ProductCard[];
  initialHasNextPage: boolean;
  initialEndCursor: string | null;
}

export const DocumentsCatalog: React.FC<DocumentsCatalogProps> = ({
  categories,
  selectedCategory,
  query,
  initialProducts,
  initialHasNextPage,
  initialEndCursor,
}) => {
  const { searchText, setSearchText, isPending, navigateTo } =
    useDebouncedSearch({
      query,
      buildParams: (text: string) => ({
        categoria: selectedCategory,
        q: text || null,
      }),
    });

  const resultsKey = `${selectedCategory ?? ""}:${query}`;
  const { products, hasNextPage, isLoadingMore, handleLoadMore } = useLoadMore({
    resultsKey,
    initialProducts,
    initialHasNextPage,
    initialEndCursor,
    loadMore: (after) =>
      loadMoreDocuments({
        category: selectedCategory,
        text: query || null,
        after,
      }),
  });

  const analyticsItems = products.map((product, index) =>
    toAnalyticsItem({ product, listName: ITEM_LISTS.catalog, index })
  );
  useTrackItemList({
    listName: ITEM_LISTS.catalog,
    listKey: resultsKey,
    items: analyticsItems,
  });
  useTrackSearch({ query, resultCount: initialProducts.length });

  const handleToggleCategory = (category: string) => {
    navigateTo({
      categoria: selectedCategory === category ? null : category,
      q: searchText || null,
    });
  };

  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSearchText(event.target.value);
  };

  const handleCategoryClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    handleToggleCategory(event.currentTarget.dataset.category ?? "");
  };

  const [featured, ...rest] = products;
  const [featuredItem, ...restItems] = analyticsItems;

  return (
    <div>
      {/* Search */}
      <div className="mt-10">
        <SearchInput value={searchText} onChange={handleSearchChange} />
      </div>

      {/* Category filters */}
      <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3">
        <button
          type="button"
          data-category=""
          onClick={handleCategoryClick}
          aria-pressed={!selectedCategory}
          className={classNames(
            "cursor-pointer text-sm uppercase md:text-xs tracking-widest transition-colors hover:text-ink",
            {
              "font-semibold text-ink underline underline-offset-4":
                !selectedCategory,
              "text-neutral-500": Boolean(selectedCategory),
            }
          )}
        >
          Todos
        </button>
        {categories.map((category) => (
          <button
            key={category.handle}
            type="button"
            data-category={category.title}
            onClick={handleCategoryClick}
            aria-pressed={selectedCategory === category.title}
            className={classNames(
              "cursor-pointer text-sm uppercase md:text-xs tracking-widest transition-colors hover:text-ink",
              {
                "font-semibold text-ink underline underline-offset-4":
                  selectedCategory === category.title,
                "text-neutral-500": selectedCategory !== category.title,
              }
            )}
          >
            {category.title}
          </button>
        ))}
      </div>

      {/* Only the results fade while a search loads — not the search box */}
      <div
        className={classNames("transition-opacity", {
          "opacity-60": isPending,
        })}
      >
        {featured ? (
          <>
            <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <FeaturedCard product={featured} analyticsItem={featuredItem} />

              {rest.map((product, index) => (
                <DocumentCard
                  key={product.handle}
                  product={product}
                  analyticsItem={restItems[index]}
                  // The featured card takes the first slot.
                  isPriority={index < FIRST_ROW_CARD_COUNT - 1}
                  // The featured card has no image, so this is the first one.
                  hasHighFetchPriority={index === 0}
                />
              ))}
            </div>

            {hasNextPage ? (
              <LoadMoreButton
                isLoading={isLoadingMore}
                onClick={handleLoadMore}
              />
            ) : null}
          </>
        ) : (
          <p className="mt-12 text-sm text-neutral-500">
            No encontramos documentos para tu búsqueda.
          </p>
        )}
      </div>
    </div>
  );
};
