export function CheckoutSkeleton() {
  return (
    <div className="mx-auto max-w-4xl space-y-6" aria-busy="true" aria-label="Loading checkout">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2.5">
          <div className="skeleton h-9 w-72 rounded-xl" />
          <div className="skeleton h-4 w-80 max-w-full rounded-lg" />
        </div>
        <div className="flex gap-2">
          <div className="skeleton h-8 w-28 rounded-xl" />
          <div className="skeleton h-8 w-24 rounded-xl" />
        </div>
      </div>

      <div className="flex items-center justify-between px-1">
        <div className="skeleton h-9 w-64 rounded-xl" />
        <div className="skeleton h-6 w-36 rounded-full" />
      </div>

      <div className="surface-stage rounded-3xl p-5 sm:p-6">
        <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[minmax(0,224px)_1fr_minmax(0,276px)] md:gap-0">
          <div className="surface-tile space-y-4 rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <div className="skeleton h-4 w-16 rounded-md" />
              <div className="skeleton h-7 w-7 rounded-lg" />
            </div>
            <div className="skeleton h-9 w-28 rounded-lg" />
            <div className="skeleton h-8 w-full rounded-lg" />
          </div>

          <div className="hidden h-44 items-center justify-center px-6 md:flex">
            <div className="skeleton h-1 w-full rounded-full" />
          </div>

          <div className="space-y-[10px]">
            {[0, 1, 2].map((i) => (
              <div key={i} className="surface-tile flex h-[64px] items-center justify-between rounded-xl px-3.5">
                <div className="space-y-1.5">
                  <div className="skeleton h-3.5 w-28 rounded-md" />
                  <div className="skeleton h-2.5 w-20 rounded-md" />
                </div>
                <div className="skeleton h-5 w-10 rounded-md" />
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <div className="skeleton h-12 flex-1 rounded-xl" />
          <div className="skeleton h-12 rounded-xl sm:w-52" />
          <div className="skeleton h-12 rounded-xl sm:w-20" />
        </div>
      </div>

      <div className="surface-stage space-y-2 rounded-2xl p-4 sm:p-5">
        <div className="skeleton mb-3 h-4 w-44 rounded-md" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-11 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="skeleton h-8 w-40 rounded-xl" />
          <div className="flex gap-2">
            <div className="skeleton h-6 w-28 rounded-lg" />
            <div className="skeleton h-6 w-32 rounded-lg" />
          </div>
        </div>
        <div className="flex gap-2">
          <div className="skeleton h-8 w-28 rounded-lg" />
          <div className="skeleton h-8 w-24 rounded-lg" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="surface-stage space-y-3 rounded-2xl p-5">
            <div className="skeleton h-3 w-24 rounded-md" />
            <div className="skeleton h-8 w-32 rounded-lg" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="surface-stage space-y-3 rounded-2xl p-5 lg:col-span-7">
          <div className="skeleton h-5 w-32 rounded-md" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-20 w-full rounded-2xl" />
          ))}
        </div>
        <div className="surface-stage space-y-3 rounded-2xl p-5 lg:col-span-5">
          <div className="skeleton h-5 w-36 rounded-md" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-14 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function CreateSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-5" aria-busy="true" aria-label="Loading studio">
      <div className="flex items-center justify-between">
        <div className="skeleton h-8 w-44 rounded-xl" />
        <div className="skeleton h-8 w-28 rounded-lg" />
      </div>
      <div className="surface-stage h-60 rounded-3xl p-6">
        <div className="skeleton h-full w-full rounded-2xl" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="surface-stage space-y-4 rounded-2xl p-6 lg:col-span-5">
          <div className="skeleton h-10 w-full rounded-xl" />
          <div className="skeleton h-10 w-full rounded-xl" />
          <div className="skeleton h-10 w-full rounded-xl" />
          <div className="skeleton h-10 w-full rounded-xl" />
        </div>
        <div className="surface-stage space-y-3 rounded-2xl p-6 lg:col-span-7">
          <div className="skeleton h-7 w-56 rounded-full" />
          <div className="skeleton h-20 w-full rounded-xl" />
          <div className="skeleton h-20 w-full rounded-xl" />
          <div className="skeleton h-12 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
