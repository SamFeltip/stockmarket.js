import { asset } from "./spectator/assets";
import type { ReactNode } from "react";
import "./company-roles.css";
import type { CompanyRole } from "../shared/company-roles";

export function CompanyHolding({ quantity, role, company }: {
    quantity: ReactNode; role?: CompanyRole; company: string;
})
{
    if (!role && typeof quantity === "string")
    {
        return <>{quantity}</>;
    }

    // Keep animated quantities mounted when their owner gains or loses a role.
    return (
        <span className={role ? "holding-role" : undefined}>
            {role && <img src={asset(`/static/imgs/icons/${role}.svg`)} alt={`${role === "chairman" ? "Chairman" : "Director"} of ${company}`} />}
            {quantity}
        </span>
    );
}
