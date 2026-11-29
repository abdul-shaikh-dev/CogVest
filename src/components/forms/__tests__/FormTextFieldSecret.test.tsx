import { fireEvent, render } from "@testing-library/react-native";

import { FormTextField } from "@/src/components/forms";

describe("hidden field show/hide toggle", () => {
  it("hides the value until shown, then hides it again", async () => {
    const view = await render(
      <FormTextField label="Passphrase" onChangeText={jest.fn()} secretName="passphrase" secureTextEntry testID="pass" value="synthetic" />,
    );
    expect(view.getByTestId("pass").props.secureTextEntry).toBe(true);
    expect(view.getByTestId("pass").props.autoCorrect).toBe(false);

    await fireEvent.press(view.getByLabelText("Show passphrase"));
    expect(view.getByTestId("pass").props.secureTextEntry).toBe(false);
    expect(view.getByTestId("pass").props.value).toBe("synthetic");

    await fireEvent.press(view.getByLabelText("Hide passphrase"));
    expect(view.getByTestId("pass").props.secureTextEntry).toBe(true);
  });

  it("adds no toggle to an ordinary field", async () => {
    const view = await render(<FormTextField label="Name" onChangeText={jest.fn()} testID="name" value="" />);
    expect(view.queryByTestId("name-reveal")).toBeNull();
    expect(view.queryByLabelText(/^Show /u)).toBeNull();
  });
});
