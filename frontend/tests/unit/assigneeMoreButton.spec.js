import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createStore } from "vuex";
import Assignee from "@/components/molecules/Assignee/Assignee.vue";

vi.mock("@/composable", () => ({
    useCustomComposable: () => ({ makeUniqueId: () => "id", debounce: (fn) => fn }),
    useGetterFunctions: () => ({ getUser: (id) => ({ _id: id, Employee_Name: `Person ${id}` }), getTeam: () => ({}) }),
}));

const Sidebar = { name: "Sidebar", props: ["visible"], template: "<i />" };
const UserProfile = { name: "UserProfile", template: "<div class='face' />" };
let wrapper;

const mountWith = (props) => {
    const store = createStore({ getters: { "settings/designations": () => [], "settings/companyUsers": () => [], "settings/teams": () => [] } });
    wrapper = mount(Assignee, {
        props: { users: ["a", "b", "c"], options: [], numOfUsers: 1, ...props },
        attachTo: document.body,
        global: { plugins: [store], stubs: { Sidebar, UserProfile }, mocks: { $t: (key) => key } },
    });
    return wrapper;
};
const picker = () => wrapper.findComponent(Sidebar).props("visible");

beforeEach(() => { document.body.innerHTML = '<div id="my-dropdown"></div>'; });
afterEach(() => wrapper.unmount());

describe("the people of a card and the \"+N\" beside them", () => {
    it("puts no control inside the button that opens the picker", () => {
        mountWith({ buttonLabel: "Assignee, change" });
        const button = wrapper.find(".assignee__row-btn");
        expect(button.element.tagName).toBe("BUTTON");
        expect(button.attributes("aria-label")).toBe("Assignee, change");
        expect(button.findAll("button, [role=button], [tabindex]")).toHaveLength(0);
        expect(button.element.closest("[role=button]")).toBeNull();
        expect(wrapper.find(".assignee__more").text()).toContain("+2");
    });

    it("opens the picker from the people, and not from \"+N\"", async () => {
        mountWith({ buttonLabel: "Assignee, change" });
        await wrapper.find(".assignee__more").trigger("click");
        expect(picker()).toBe(false);
        await wrapper.find(".assignee__row-btn").trigger("click");
        expect(picker()).toBe(true);
    });

    it("keeps the row as the control where no button label is given", async () => {
        mountWith({});
        expect(wrapper.find(".assignee__row-btn").exists()).toBe(false);
        expect(wrapper.findAll(".face")).toHaveLength(1);
        await wrapper.find("[role=button]").trigger("click");
        expect(picker()).toBe(true);
    });
});
