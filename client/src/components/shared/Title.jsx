import React from "react";
import { Helmet } from "react-helmet-async";

const Title = ({
  title = "Talksy",
  description = "Talksy: end-to-end encrypted chat with friends and groups",
}) => {
  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
    </Helmet>
  );
};

export default Title;
