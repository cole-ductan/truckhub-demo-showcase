import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { chicagoNow, offsetDate, type Occurrence } from "@/lib/discovery";

// The generated Supabase types will be refreshed against staging once this migration is applied.
export function discoveryTable() {
  return supabase.from("discovery_occurrences" as never);
}

export function useDiscovery(id?: string, past = false) {
  const { date } = chicagoNow();
  return useQuery({
    queryKey: ["public-discovery", id, date, past],
    refetchInterval: 60_000,
    queryFn: async (): Promise<Occurrence[]> => {
      let query = discoveryTable().select("*");
      if (id) query = query.eq("id", id).in("status", ["published", "cancelled"]);
      else if (past) query = query.eq("status", "published").gte("event_date", offsetDate(date, -90)).lte("event_date", date);
      else query = query.eq("status", "published").gte("event_date", date).lte("event_date", offsetDate(date, 180));
      const { data, error } = await query.order("event_date", { ascending: !past }).order("start_time");
      if (error) throw error;
      return (data ?? []) as Occurrence[];
    },
  });
}

export function useQueryVendors() {
  return useQuery({
    queryKey: ["public-verified-vendors"],
    queryFn: async () => {
      const { data, error } = await supabase.from("businesses")
        .select("id,slug,name,cuisine,city").eq("is_published", true).eq("is_demo", false).order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
}
