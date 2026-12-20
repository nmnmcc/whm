-- To see something was to change it. Nobody loses what they could do.
UPDATE roles SET permissions = (
    SELECT coalesce(jsonb_agg(DISTINCT granted), '[]')
        FROM jsonb_array_elements_text(roles.permissions) AS had (permission)
        LEFT JOIN (VALUES
            ('customers', '{customers.change,customers.delete,customers.access,customers.act}'::text[]),
            ('orders', '{orders.change}'),
            ('billing', '{billing.change,billing.delete}'),
            ('services', '{services.change,services.passwords,services.commands}'),
            ('support', '{support.change,support.delete}'),
            ('catalog', '{catalog.change,catalog.delete}'),
            ('content', '{content.change,content.delete}'),
            ('reports', '{reports.income,reports.gateways,reports.recurring,reports.taxes,reports.aging,reports.credit,reports.customers,reports.top_customers,reports.products,reports.promotions,reports.affiliates,reports.cancellations,reports.domains,reports.servers,reports.support}'),
            ('settings', '{settings.change,settings.delete}'),
            ('admins', '{admins.change,admins.delete}')
        ) AS finer (area, names) ON area = permission
        CROSS JOIN LATERAL unnest(coalesce(names, ARRAY[permission])) AS granted
);
