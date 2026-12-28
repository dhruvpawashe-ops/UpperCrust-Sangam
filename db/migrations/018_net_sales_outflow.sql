-- The NJ Investor List shows 0 net sales for a client who redeemed more than they invested. Put the real
-- (negative) figure back for data already loaded from it: gross sales less redemptions.
UPDATE investors SET net_sales_fy = gross_sales_fy - redemptions_fy
 WHERE net_sales_fy = 0 AND redemptions_fy > gross_sales_fy;
UPDATE investors SET net_sales_cy = gross_sales_cy - redemptions_cy
 WHERE net_sales_cy = 0 AND redemptions_cy > gross_sales_cy;
UPDATE investor_snapshots SET net_sales_fy = gross_sales_fy - redemptions_fy
 WHERE net_sales_fy = 0 AND redemptions_fy > gross_sales_fy;
UPDATE investor_snapshots SET net_sales_cy = gross_sales_cy - redemptions_cy
 WHERE net_sales_cy = 0 AND redemptions_cy > gross_sales_cy;
